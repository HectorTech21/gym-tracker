"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorBox, Field, PageHeader, Sheet, Spinner, inputClass } from "@/components/ui";
import { SetSheet } from "@/components/workout/SetSheet";
import { supabase } from "@/lib/supabase/client";
import { flush } from "@/lib/outbox";
import { capFirst, fmtHours, fmtKg, fmtLongDay } from "@/lib/format";
import { defaultFinishTimes, finishTimesToISO } from "@/lib/sessionTimes";
import { clearSummary, discardActiveSession, normExercise, normSet, resumeSession, useActiveSession } from "@/lib/data";
import type { Exercise, WorkoutSession, WorkoutSet } from "@/lib/types";

type SetWithExercise = WorkoutSet & { exercise: Exercise };

const typeBadge = {
  warmup: { label: "C", className: "bg-warmup/15 text-warmup" }, // solo datos antiguos (se ocultan)
  effective: { label: "E", className: "bg-accent/15 text-accent" },
  dropset: { label: "D", className: "bg-drop/15 text-drop" },
} as const;

export default function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [sets, setSets] = useState<SetWithExercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SetWithExercise | null>(null);
  // "Marcar como terminado" (sesiones sin ended_at): horas elegidas en la hoja.
  const [finishing, setFinishing] = useState<{ start: string; end: string; error: string | null; saving: boolean } | null>(null);
  const isActive = useActiveSession()?.id === id;

  const load = useCallback(async () => {
    await flush(); // primero, subir lo pendiente
    const db = supabase();
    const [s, w] = await Promise.all([
      db.from("workout_sessions").select("*").eq("id", id).maybeSingle(),
      db.from("workout_sets").select("*, exercise:exercises(*)").eq("session_id", id).order("created_at"),
    ]);
    if (s.error || w.error) {
      setError(`No se pudo cargar la sesión (${(s.error ?? w.error)!.message}).`);
      return;
    }
    if (!s.data) {
      setError("Sesión no encontrada.");
      return;
    }
    setError(null);
    setSession(s.data as WorkoutSession);
    setSets(
      (w.data as Record<string, unknown>[]).map((r) => ({
        ...normSet(r),
        exercise: normExercise(r.exercise as Record<string, unknown>),
      })),
    );
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const map = new Map<string, SetWithExercise[]>();
    for (const s of (sets ?? []).filter((x) => x.set_type !== "warmup")) map.set(s.exercise_id, [...(map.get(s.exercise_id) ?? []), s]);
    return [...map.values()].map((g) => g.sort((a, b) => a.set_index - b.set_index));
  }, [sets]);

  const workCount = sets?.filter((s) => s.set_type !== "warmup").length ?? 0;
  const rawDuration =
    session?.ended_at && session.started_at
      ? (new Date(session.ended_at).getTime() - new Date(session.started_at).getTime()) / 1000
      : null;
  // Si se cerró días después (entreno olvidado), la duración no es real: no se muestra.
  const duration = rawDuration != null && rawDuration > 0 && rawDuration < 5 * 3600 ? rawDuration : null;

  async function saveEdit(draft: { weight: number; reps: number; set_type: WorkoutSet["set_type"]; rir: number | null }) {
    if (!editing) return;
    const { error } = await supabase()
      .from("workout_sets")
      .update({ weight: draft.weight, reps: draft.reps, set_type: draft.set_type, rir: draft.rir })
      .eq("id", editing.id);
    if (error) return alert(`No se pudo guardar: ${error.message}`);
    setSets((prev) => prev!.map((s) => (s.id === editing.id ? { ...s, ...draft } : s)));
    clearSummary(id);
    setEditing(null);
  }

  async function removeSet() {
    if (!editing) return;
    const { error } = await supabase().from("workout_sets").delete().eq("id", editing.id);
    if (error) return alert(`No se pudo borrar: ${error.message}`);
    setSets((prev) => prev!.filter((s) => s.id !== editing.id));
    clearSummary(id);
    setEditing(null);
  }

  async function removeSession() {
    if (!confirm("¿Borrar esta sesión y todas sus series? No se puede deshacer.")) return;
    const { error } = await supabase().from("workout_sessions").delete().eq("id", id);
    if (error) return alert(`No se pudo borrar: ${error.message}`);
    if (isActive) discardActiveSession();
    router.replace("/historial");
  }

  function openFinish() {
    if (!session || !sets) return;
    const times = defaultFinishTimes(session, sets.map((s) => s.created_at ?? "").filter(Boolean));
    setFinishing({ ...times, error: null, saving: false });
  }

  /** Pone started_at y ended_at: la sesión pasa a contar para récords y comparaciones. */
  async function saveFinish() {
    if (!session || !finishing) return;
    const r = finishTimesToISO(session.performed_on, finishing.start, finishing.end);
    if ("error" in r) return setFinishing({ ...finishing, error: r.error });
    setFinishing({ ...finishing, saving: true, error: null });
    const { error } = await supabase().from("workout_sessions").update(r).eq("id", id);
    if (error) return setFinishing({ ...finishing, saving: false, error: `No se pudo guardar: ${error.message}` });
    setSession({ ...session, ...r });
    clearSummary(id);
    setFinishing(null);
  }

  function reopen() {
    if (!session) return;
    clearSummary(id);
    resumeSession({ ...session, ended_at: null });
    router.push("/entreno");
  }

  const back = (
    <Link href="/historial" className="mb-1 inline-block text-sm text-accent">
      ‹ Historial
    </Link>
  );

  return (
    <>
      <PageHeader title={session?.routine_name ?? "Sesión"} back={back} />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!sets && !error && <Spinner />}
      {session && sets && (
        <div className="space-y-4 px-4">
          <div className="text-sm text-muted">
            {capFirst(fmtLongDay(session.performed_on))}
            {duration != null && ` · ${fmtHours(duration)}`}
            {` · ${workCount} series`}
          </div>

          {isActive && (
            <Link href="/entreno">
              <Button variant="primary" className="w-full">
                Continuar entreno
              </Button>
            </Link>
          )}

          {!isActive && !session.ended_at && workCount > 0 && (
            <div className="rounded-2xl border border-drop/40 bg-drop/10 p-3 text-sm">
              <p className="text-drop">
                Esta sesión no está marcada como terminada: no cuenta para récords ni comparaciones.
              </p>
              <Button className="mt-2 w-full" onClick={openFinish}>
                Marcar como terminado
              </Button>
            </div>
          )}

          {/* También sin ended_at (p. ej. sesiones recuperadas de la cola), si tiene series. */}
          {!isActive && (session.ended_at || workCount > 0) && (
            <Link href={`/historial/${id}/resumen`}>
              <Button variant="primary" className="w-full">
                Ver resumen
              </Button>
            </Link>
          )}

          {groups.length === 0 && <p className="text-muted">Sesión sin series.</p>}
          {groups.map((g) => {
            const ex = g[0].exercise;
            return (
              <Card key={ex.id} className="p-0">
                <div className="px-4 pt-4 pb-2">
                  <div className="font-bold">{ex.name}</div>
                  {ex.load_type === "per_side" && <div className="text-xs text-muted">Peso por lado</div>}
                </div>
                <ul className="divide-y divide-line">
                  {g.map((s) => (
                    <li key={s.id}>
                      <button
                        className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
                        onClick={() => setEditing(s)}
                      >
                        <span
                          className={`flex size-7 items-center justify-center rounded-lg text-xs font-bold ${typeBadge[s.set_type].className}`}
                        >
                          {typeBadge[s.set_type].label}
                        </span>
                        <span className="tabular text-lg font-semibold">
                          {fmtKg(s.weight)} × {s.reps}
                        </span>
                        {s.rir != null && <span className="text-xs text-muted">RIR {s.rir}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}

          {!isActive && session.ended_at && (
            <Button className="w-full" onClick={reopen}>
              Reabrir para añadir series
            </Button>
          )}
          <Button variant="danger" className="w-full" onClick={removeSession}>
            Borrar sesión
          </Button>
        </div>
      )}

      {editing && (
        <SetSheet
          open
          exercise={editing.exercise}
          initial={{ weight: editing.weight, reps: editing.reps, set_type: editing.set_type, rir: editing.rir }}
          isEdit
          onClose={() => setEditing(null)}
          onSave={saveEdit}
          onDelete={removeSet}
        />
      )}
      <Sheet open={Boolean(finishing)} onClose={() => setFinishing(null)} title="Marcar como terminado">
        {finishing && session && (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              {capFirst(fmtLongDay(session.performed_on))}. Pon a qué hora empezaste y terminaste.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Inicio">
                <input
                  type="time"
                  className={`${inputClass} tabular text-center text-lg`}
                  value={finishing.start}
                  onChange={(e) => setFinishing({ ...finishing, start: e.target.value, error: null })}
                />
              </Field>
              <Field label="Fin">
                <input
                  type="time"
                  className={`${inputClass} tabular text-center text-lg`}
                  value={finishing.end}
                  onChange={(e) => setFinishing({ ...finishing, end: e.target.value, error: null })}
                />
              </Field>
            </div>
            {finishing.error && <p className="text-sm text-danger">{finishing.error}</p>}
            <Button variant="primary" size="lg" className="w-full" disabled={finishing.saving} onClick={saveFinish}>
              {finishing.saving ? "Guardando…" : "Guardar y marcar como terminado"}
            </Button>
          </div>
        )}
      </Sheet>
    </>
  );
}
