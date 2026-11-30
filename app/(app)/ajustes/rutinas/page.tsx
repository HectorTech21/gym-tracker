"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { WEEKDAY_SHORT } from "@/lib/format";
import type { Routine } from "@/lib/types";

type Row = Routine & { routine_exercises: { count: number }[] };

export default function RoutinesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void supabase()
      .from("routines")
      .select("*, routine_exercises(count)")
      .is("archived_at", null)
      .order("position")
      .then(({ data, error }) => (error ? setError(error.message) : setRows(data as Row[])));
  }, []);

  async function create() {
    const name = prompt("Nombre de la rutina", `Día ${String.fromCharCode(65 + (rows?.length ?? 0))}`);
    if (!name?.trim()) return;
    const { data, error } = await supabase()
      .from("routines")
      .insert({ name: name.trim(), position: rows?.length ?? 0 })
      .select("id")
      .single();
    if (error) return alert(`No se pudo crear: ${error.message}`);
    router.push(`/ajustes/rutinas/${data.id}`);
  }

  async function move(i: number, dir: -1 | 1) {
    if (!rows) return;
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
    const db = supabase();
    await Promise.all(next.map((r, pos) => db.from("routines").update({ position: pos }).eq("id", r.id)));
  }

  return (
    <>
      <PageHeader
        title="Rutinas"
        back={
          <Link href="/ajustes" className="mb-1 inline-block text-sm text-accent">
            ‹ Ajustes
          </Link>
        }
        right={
          <Button size="sm" variant="primary" onClick={create}>
            + Nueva
          </Button>
        }
      />
      {error && <ErrorBox message={error} />}
      {!rows && !error && <Spinner />}
      {rows && (
        <div className="space-y-3 px-4">
          {rows.length === 0 && <p className="text-muted">No hay rutinas.</p>}
          {rows.map((r, i) => (
            <Card key={r.id} className="flex items-center gap-2 p-2">
              <Link href={`/ajustes/rutinas/${r.id}`} className="min-w-0 flex-1 rounded-2xl p-2 active:bg-surface-2">
                <div className="text-lg font-bold">{r.name}</div>
                <div className="flex items-center gap-2 text-sm text-muted">
                  <span className="flex gap-1">
                    {WEEKDAY_SHORT.map((d, k) => (
                      <span key={d} className={r.weekdays.includes(k + 1) ? "font-bold text-accent" : "text-line"}>
                        {d}
                      </span>
                    ))}
                  </span>
                  · {r.routine_exercises[0]?.count ?? 0} ejercicios
                </div>
              </Link>
              <div className="flex flex-col gap-1">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="h-9 w-11 rounded-xl bg-surface-2 disabled:opacity-30" aria-label="Subir">
                  ↑
                </button>
                <button
                  onClick={() => move(i, 1)}
                  disabled={i === rows.length - 1}
                  className="h-9 w-11 rounded-xl bg-surface-2 disabled:opacity-30"
                  aria-label="Bajar"
                >
                  ↓
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
