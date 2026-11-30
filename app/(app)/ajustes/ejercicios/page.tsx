"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { normExercise } from "@/lib/data";
import { fmtKg } from "@/lib/format";
import { rangesLabel } from "@/lib/training/plan";
import type { Exercise, Muscle } from "@/lib/types";

export default function ExercisesPage() {
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = supabase();
    Promise.all([db.from("exercises").select("*").order("name"), db.from("muscles").select("*").order("position")]).then(
      ([e, m]) => {
        if (e.error || m.error) return setError((e.error ?? m.error)!.message);
        setExercises((e.data as Record<string, unknown>[]).map(normExercise));
        setMuscles(m.data as Muscle[]);
      },
    );
  }, []);

  const groups = useMemo(() => {
    const visible = (exercises ?? []).filter((e) => showArchived || !e.archived_at);
    return muscles
      .map((m) => ({ muscle: m, items: visible.filter((e) => e.primary_muscle_id === m.id) }))
      .filter((g) => g.items.length > 0);
  }, [exercises, muscles, showArchived]);

  const archivedCount = exercises?.filter((e) => e.archived_at).length ?? 0;

  return (
    <>
      <PageHeader
        title="Ejercicios"
        back={
          <Link href="/ajustes" className="mb-1 inline-block text-sm text-accent">
            ‹ Ajustes
          </Link>
        }
        right={
          <Link href="/ajustes/ejercicios/nuevo">
            <Button size="sm" variant="primary">
              + Nuevo
            </Button>
          </Link>
        }
      />
      {error && <ErrorBox message={error} />}
      {!exercises && !error && <Spinner />}
      {exercises && (
        <div className="space-y-4 px-4">
          {groups.map((g) => (
            <section key={g.muscle.id}>
              <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">{g.muscle.name}</h2>
              <Card className="p-0">
                <ul className="divide-y divide-line">
                  {g.items.map((e) => (
                    <li key={e.id}>
                      <Link href={`/ajustes/ejercicios/${e.id}`} className="block px-4 py-3 active:bg-surface-2">
                        <div className={`font-semibold ${e.archived_at ? "text-muted line-through" : ""}`}>{e.name}</div>
                        <div className="text-xs text-muted">
                          {e.category === "compound" ? "Básico" : "Aislamiento"} · {rangesLabel(e.rep_ranges)} · +
                          {fmtKg(e.weight_increment)} kg{e.load_type === "per_side" ? " por lado" : ""}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))}
          {archivedCount > 0 && (
            <Button variant="ghost" className="w-full" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? "Ocultar archivados" : `Ver archivados (${archivedCount})`}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
