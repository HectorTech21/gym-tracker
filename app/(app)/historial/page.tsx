"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { fmtDay } from "@/lib/format";
import { useActiveSession } from "@/lib/data";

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

  return (
    <>
      <PageHeader title="Historial" />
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
                    <div className="text-sm capitalize text-muted">{fmtDay(r.performed_on)}</div>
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
