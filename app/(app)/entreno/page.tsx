"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { SyncStatus } from "@/components/SyncStatus";
import { useRestTimer } from "@/components/RestTimer";
import { ExerciseCard, type SlotRow } from "@/components/workout/ExerciseCard";
import { SetSheet, type SetDraft } from "@/components/workout/SetSheet";
import { RecordToast, type RecordToastData } from "@/components/RecordToast";
import {
  deleteSet,
  fetchRecordContext,
  fetchSessionSets,
  fetchWorkoutBundle,
  finishSession,
  getActiveSession as getActiveSessionSnapshot,
  saveSet,
  saveSummary,
  useActiveSession,
  type RecordContext,
  type WorkoutBundle,
  type WorkoutItem,
} from "@/lib/data";
import { buildPlan, splitByType } from "@/lib/training/plan";
import { checkRecord } from "@/lib/training/records";
import { buildSummary } from "@/lib/training/summary";
import type { WorkoutSession, WorkoutSet } from "@/lib/types";

interface SheetState {
  item: WorkoutItem;
  row: SlotRow | null; // null = serie extra
  initial: SetDraft;
  rangeLabel: string | null;
}

export default function WorkoutPage() {
  const router = useRouter();
  const timer = useRestTimer();
  const session = useActiveSession();
  const [bundle, setBundle] = useState<WorkoutBundle | null>(null);
  const [offline, setOffline] = useState(false);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [recordCtx, setRecordCtx] = useState<RecordContext>({ bests: {}, previous: null });
  const [toast, setToast] = useState<RecordToastData | null>(null);

  const load = useCallback(async (s: WorkoutSession) => {
    try {
      const [{ bundle, offline }, sets] = await Promise.all([fetchWorkoutBundle(s), fetchSessionSets(s.id)]);
      setError(null);
      setBundle(bundle);
      setOffline(offline);
      setSets(sets);
      // Récords y comparación: no bloquea la pantalla; sin datos, simplemente no hay avisos.
      void fetchRecordContext(s, [...new Set(bundle.items.map((i) => i.exercise_id))]).then(setRecordCtx);
    } catch (e) {
      setError(`No se pudo cargar el entreno (${(e as Error).message}). Comprueba la conexión.`);
    }
  }, []);

  // Cargar al abrir (la sesión se identifica por su id; el objeto puede cambiar).
  const sessionId = session?.id;
  useEffect(() => {
    const s = sessionId ? getActiveSessionSnapshot() : null;
    if (s) void load(s);
  }, [sessionId, load]);

  // Mantener la pantalla encendida durante el entreno (si el navegador lo permite).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        /* no soportado o denegado */
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void request();
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);

  // Filas (plan + series apuntadas) por ejercicio. Los calentamientos antiguos no se muestran.
  const cards = useMemo(() => {
    if (!bundle) return [];
    return bundle.items.map((item) => {
      const ex = item.exercise;
      const last = bundle.last.filter((l) => l.exercise_id === item.exercise_id && l.set_type !== "warmup");
      const today = sets
        .filter((s) => s.exercise_id === item.exercise_id && s.set_type !== "warmup")
        .sort((a, b) => a.set_index - b.set_index);
      const plan = buildPlan(ex, item, last);
      const logged = splitByType(today) as { effective: WorkoutSet[]; dropset: WorkoutSet[] };
      const rows: SlotRow[] = plan.map((slot) => ({
        key: `${item.id}:${slot.index}`,
        slot,
        logged: logged[slot.type][slot.groupIndex] ?? null,
      }));
      const nEffective = plan.filter((p) => p.type === "effective").length;
      const nDropset = plan.length - nEffective;
      [...logged.effective.slice(nEffective), ...logged.dropset.slice(nDropset)]
        .sort((a, b) => a.set_index - b.set_index)
        .forEach((s) => rows.push({ key: `${item.id}:x:${s.id}`, slot: null, logged: s }));
      return { item, rows, last, today };
    });
  }, [bundle, sets]);

  const currentKey = useMemo(() => {
    for (const c of cards) {
      const r = c.rows.find((r) => r.slot && !r.logged);
      if (r) return r.key;
    }
    return null;
  }, [cards]);

  // Progreso: series efectivas y dropsets. Las series extra suman al hecho Y al total.
  const workDone = cards.reduce((n, c) => n + c.today.length, 0);
  const plannedWork = cards.reduce((n, c) => n + c.rows.length, 0);
  const progressPct = plannedWork > 0 ? Math.min(100, (workDone / plannedWork) * 100) : 0;

  function restFor(item: WorkoutItem) {
    const s = bundle!.settings;
    return (
      item.rest_seconds ??
      item.exercise.rest_seconds ??
      (item.exercise.category === "compound" ? s.rest_compound_s : s.rest_isolation_s)
    );
  }

  function persist(item: WorkoutItem, draft: SetDraft & { weight: number }, existing: WorkoutSet | null) {
    if (!session) return;
    const today = sets.filter((s) => s.exercise_id === item.exercise_id);
    const set: WorkoutSet = existing
      ? { ...existing, weight: draft.weight, reps: draft.reps, set_type: draft.set_type, rir: draft.rir }
      : {
          id: crypto.randomUUID(),
          session_id: session.id,
          exercise_id: item.exercise_id,
          set_index: today.reduce((m, s) => Math.max(m, s.set_index + 1), 0),
          set_type: draft.set_type,
          weight: draft.weight,
          reps: draft.reps,
          rir: draft.rir,
          is_per_side: item.exercise.load_type === "per_side",
          created_at: new Date().toISOString(),
        };
    saveSet(set);
    setSets((prev) => (existing ? prev.map((s) => (s.id === set.id ? set : s)) : [...prev, set]));
    if (!existing) {
      timer.start(restFor(item), item.exercise.name);
      const hit = checkRecord(set, recordCtx.bests[item.exercise_id], today);
      if (hit) setToast({ key: set.id, exercise: item.exercise.name, hit, perSide: set.is_per_side });
    }
  }

  function quickLog(item: WorkoutItem, row: SlotRow) {
    const s = row.slot?.suggestion;
    if (!s || !row.slot) return;
    persist(item, { weight: s.weight, reps: s.reps, set_type: row.slot.type, rir: null }, null);
  }

  function openRow(item: WorkoutItem, row: SlotRow, today: WorkoutSet[]) {
    if (row.logged) {
      setSheet({
        item,
        row,
        initial: { weight: row.logged.weight, reps: row.logged.reps, set_type: row.logged.set_type, rir: row.logged.rir },
        rangeLabel: row.slot?.repMin != null ? `${row.slot.repMin}–${row.slot.repMax}` : null,
      });
      return;
    }
    const slot = row.slot!;
    const prev = today[today.length - 1];
    setSheet({
      item,
      row,
      initial: {
        weight: slot.suggestion?.weight ?? prev?.weight ?? null,
        reps: slot.suggestion?.reps ?? slot.repMin ?? prev?.reps ?? item.exercise.rep_ranges[0]?.[0] ?? 10,
        set_type: slot.type,
        rir: null,
      },
      rangeLabel: slot.repMin != null ? `${slot.repMin}–${slot.repMax}` : null,
    });
  }

  function openExtra(item: WorkoutItem, today: WorkoutSet[]) {
    const prev = today[today.length - 1];
    setSheet({
      item,
      row: null,
      initial: {
        weight: prev?.weight ?? null,
        reps: prev?.reps ?? item.exercise.rep_ranges[0]?.[0] ?? 10,
        set_type: "effective",
        rir: null,
      },
      rangeLabel: null,
    });
  }

  function onFinish() {
    if (!session) return;
    const pending = plannedWork - workDone;
    const msg =
      pending > 0
        ? `Quedan ${pending} series sin apuntar. ¿Terminar el entreno igualmente?`
        : "¿Terminar el entreno?";
    if (!confirm(msg)) return;
    // El resumen se calcula aquí, en el móvil (funciona sin red), con las marcas ANTERIORES a hoy.
    const summary = buildSummary({
      session: { ...session, ended_at: new Date().toISOString() },
      sets,
      exerciseNames: Object.fromEntries((bundle?.items ?? []).map((i) => [i.exercise_id, i.exercise.name])),
      bests: recordCtx.bests,
      previous: recordCtx.previous,
    });
    saveSummary(summary);
    finishSession(session, sets);
    timer.stop();
    router.replace(`/historial/${session.id}/resumen`);
  }

  if (session === undefined) return <Spinner />;
  if (session === null) {
    return (
      <>
        <PageHeader title="Entreno" />
        <div className="px-4 text-muted">
          No hay ningún entreno en curso.{" "}
          <Link href="/" className="font-semibold text-accent">
            Empezar uno
          </Link>
        </div>
      </>
    );
  }

  const sheetLogged = sheet?.row?.logged ?? null;

  return (
    <>
      <PageHeader title={session.routine_name ?? "Entreno"} right={<SyncStatus />}>
        {bundle && plannedWork > 0 && (
          <div className="mt-2" role="progressbar" aria-valuemin={0} aria-valuemax={plannedWork} aria-valuenow={workDone}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="text-muted">Series</span>
              <span className="tabular font-bold">
                {workDone}/{plannedWork}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </PageHeader>
      {offline && (
        <div className="mx-4 mb-3 rounded-2xl bg-drop/10 px-4 py-2 text-sm text-drop">
          Sin conexión: usando datos guardados. Las series se sincronizarán solas.
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={() => load(session)} />}
      {!bundle && !error && <Spinner />}
      {bundle && (
        <div className="space-y-4 px-4">
          {cards.length === 0 && (
            <p className="text-muted">Esta rutina no tiene ejercicios. Añádelos en Ajustes → Rutinas.</p>
          )}
          {cards.map(({ item, rows, last, today }) => (
            <ExerciseCard
              key={item.id}
              item={item}
              rows={rows}
              last={last}
              currentKey={currentKey}
              onQuickLog={(row) => quickLog(item, row)}
              onOpen={(row) => openRow(item, row, today)}
              onAddExtra={() => openExtra(item, today)}
            />
          ))}
          <Button variant="primary" size="lg" className="w-full" onClick={onFinish}>
            Terminar entreno
          </Button>
        </div>
      )}

      {sheet && (
        <SetSheet
          open
          exercise={sheet.item.exercise}
          initial={sheet.initial}
          rangeLabel={sheet.rangeLabel}
          isEdit={Boolean(sheetLogged)}
          onClose={() => setSheet(null)}
          onSave={(draft) => {
            persist(sheet.item, draft, sheetLogged);
            setSheet(null);
          }}
          onDelete={
            sheetLogged
              ? () => {
                  deleteSet(sheetLogged.id);
                  setSets((prev) => prev.filter((s) => s.id !== sheetLogged.id));
                  setSheet(null);
                }
              : undefined
          }
        />
      )}
      <RecordToast data={toast} onDone={() => setToast(null)} />
    </>
  );
}
