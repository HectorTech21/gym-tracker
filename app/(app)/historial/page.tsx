"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { capFirst, fmtDay } from "@/lib/format";
import { useActiveSession } from "@/lib/data";
import { useOutbox } from "@/lib/outbox";
import { localSessions } from "@/lib/recovery";
import { TrainingCalendar } from "@/components/TrainingCalendar";
import { useTraining } from "@/lib/useTraining";

interface Row {
  id: string;
  routine_name: string | null;
  performed_on: string;
  started_at: string;
  ended_at: string | null;
  workout_sets: { set_type: string; exercise_id: string }[];
}

const PAGE = 30;

export default function HistoryPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const activeId = useActiveSession()?.id ?? null;
  const outbox = useOutbox();
  const training = useTraining();
  // Ids de la cola que SÍ existen en el servidor aunque no salgan en la página cargada.
  const [onServer, setOnServer] = useState<Set<string>>(new Set());

  const load = useCallback(async (offset: number) => {
    const { data, error } = await supabase()
      .from("workout_sessions")
      .select("id, routine_name, performed_on, started_at, ended_at, workout_sets(set_type, exercise_id)")
      .order("performed_on", { ascending: false })
      .order("started_at", { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (error) {
      setError(`No se pudo cargar el historial (${error.message}).`);
      return;
    }
    setError(null);
    setRows((prev) => [...(offset === 0 ? [] : (prev ?? [])), ...(data as Row[])]);
    setHasMore((data?.length ?? 0) === PAGE);
  }, []);

  useEffect(() => {
    void load(0);
  }, [load]);

  // Entrenos que solo están en el móvil: en la cola (pendientes o rechazados) y no en el servidor.
  const local = useMemo(
    () => localSessions(outbox.pending, outbox.failed.map((f) => f.op)),
    [outbox.pending, outbox.failed],
  );
  const unknownIds = useMemo(() => {
    const listed = new Set((rows ?? []).map((r) => r.id));
    return local.map((l) => l.id).filter((id) => !listed.has(id));
  }, [local, rows]);
  const unknownKey = unknownIds.join(",");

  useEffect(() => {
    if (!unknownKey) return;
    void supabase()
      .from("workout_sessions")
      .select("id")
      .in("id", unknownKey.split(","))
      .then(({ data, error }) => {
        if (!error) setOnServer(new Set((data ?? []).map((r: { id: string }) => r.id)));
      });
  }, [unknownKey]);

  const pendingSessions = local
    .filter((l) => unknownIds.includes(l.id) && !onServer.has(l.id))
    .sort((a, b) => (a.performed_on < b.performed_on ? 1 : -1));

  return (
    <>
      <PageHeader title="Historial" />
      <section className="mb-4 px-4">{training ? <TrainingCalendar data={training} /> : <div className="h-56 animate-pulse rounded-3xl bg-surface" />}</section>
      {pendingSessions.length > 0 && (
        <section className="mb-4 space-y-3 px-4">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-drop">Pendientes de subir</h2>
          {pendingSessions.map((p) => (
            <Link key={p.id} href="/ajustes" className="block">
              <Card className="flex items-center justify-between border-drop/40 active:bg-surface-2">
                <div>
                  <div className="text-sm text-muted">{capFirst(fmtDay(p.performed_on))}</div>
                  <div className="text-lg font-bold">{p.routine_name}</div>
                  <div className="text-sm text-muted">
                    {p.sets} series en el móvil{p.rejected > 0 ? ` · ${p.rejected} rechazadas` : ""}
                  </div>
                </div>
                <span className="rounded-full bg-drop/15 px-3 py-1 text-xs font-semibold text-drop">
                  {p.rejected > 0 ? "Rechazado" : "Pendiente"}
                </span>
              </Card>
            </Link>
          ))}
        </section>
      )}
      {error && <ErrorBox message={error} onRetry={() => load(0)} />}
      {!rows && !error && <Spinner />}
      {rows && (
        <div className="space-y-3 px-4">
          {rows.length === 0 && <p className="text-muted">Todavía no hay entrenos.</p>}
          {rows.map((r) => {
            const work = r.workout_sets.filter((s) => s.set_type !== "warmup");
            const effective = work.length;
            const exercises = new Set(work.map((s) => s.exercise_id)).size;
            const inProgress = r.id === activeId;
            return (
              <Link key={r.id} href={`/historial/${r.id}`} className="block">
                <Card className="flex items-center justify-between active:bg-surface-2">
                  <div>
                    <div className="text-sm text-muted">{capFirst(fmtDay(r.performed_on))}</div>
                    <div className="text-lg font-bold">{r.routine_name ?? "Entreno"}</div>
                    <div className="text-sm text-muted">
                      {exercises} ejercicios · {effective} series
                    </div>
                  </div>
                  {inProgress ? (
                    <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent">En curso</span>
                  ) : (
                    <span className="text-2xl text-muted">›</span>
                  )}
                </Card>
              </Link>
            );
          })}
          {hasMore && (
            <Button className="w-full" onClick={() => load(rows.length)}>
              Cargar más
            </Button>
          )}
        </div>
      )}
    </>
  );
}
