"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, Field, PageHeader, Sheet, Spinner, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { normExercise } from "@/lib/data";
import { WEEKDAY_SHORT } from "@/lib/format";
import type { Exercise, Routine, RoutineExercise } from "@/lib/types";

type Item = RoutineExercise & { exercise: Exercise };

export default function RoutineEditPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [allExercises, setAllExercises] = useState<Exercise[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    const db = supabase();
    const [r, it, ex] = await Promise.all([
      db.from("routines").select("*").eq("id", id).maybeSingle(),
      db.from("routine_exercises").select("*, exercise:exercises(*)").eq("routine_id", id).order("position"),
      db.from("exercises").select("*").is("archived_at", null).order("name"),
    ]);
    const err = r.error ?? it.error ?? ex.error;
    if (err) return setError(err.message);
    if (!r.data) return setError("Rutina no encontrada.");
    setRoutine(r.data as Routine);
    setItems(
      (it.data as Record<string, unknown>[]).map((row) => ({
        ...(row as unknown as RoutineExercise),
        exercise: normExercise(row.exercise as Record<string, unknown>),
      })),
    );
    setAllExercises((ex.data as Record<string, unknown>[]).map(normExercise));
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveRoutine() {
    if (!routine) return;
    const { error } = await supabase()
      .from("routines")
      .update({ name: routine.name.trim(), description: routine.description?.trim() || null, weekdays: routine.weekdays })
      .eq("id", id);
    if (error) return alert(`No se pudo guardar: ${error.message}`);
    setDirty(false);
  }

  function toggleDay(d: number) {
    setDirty(true);
    setRoutine((r) => ({
      ...r!,
      weekdays: r!.weekdays.includes(d) ? r!.weekdays.filter((x) => x !== d) : [...r!.weekdays, d].sort(),
    }));
  }

  async function move(i: number, dir: -1 | 1) {
    if (!items) return;
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
    const { error } = await supabase().rpc("reorder_routine_exercises", {
      p_routine_id: id,
      p_ids: next.map((x) => x.id),
    });
    if (error) alert(`No se pudo reordenar: ${error.message}`);
  }

  async function updateItem(itemId: string, values: Partial<RoutineExercise>) {
    setItems((prev) => prev!.map((x) => (x.id === itemId ? { ...x, ...values } : x)));
    const { error } = await supabase().from("routine_exercises").update(values).eq("id", itemId);
    if (error) alert(`No se pudo guardar: ${error.message}`);
  }

  async function removeItem(item: Item) {
    if (!confirm(`¿Quitar "${item.exercise.name}" de la rutina? El historial se conserva.`)) return;
    const { error } = await supabase().from("routine_exercises").delete().eq("id", item.id);
    if (error) return alert(`No se pudo quitar: ${error.message}`);
    setItems((prev) => prev!.filter((x) => x.id !== item.id));
  }

  async function addExercise(ex: Exercise) {
    const { data, error } = await supabase()
      .from("routine_exercises")
      .insert({
        routine_id: id,
        exercise_id: ex.id,
        position: items?.length ?? 0,
        working_sets: Math.max(1, ex.rep_ranges.length),
      })
      .select("*")
      .single();
    if (error) return alert(`No se pudo añadir: ${error.message}`);
    setItems((prev) => [...(prev ?? []), { ...(data as RoutineExercise), exercise: ex }]);
    setPicking(false);
  }

  async function archive() {
    if (!confirm("¿Archivar esta rutina? Desaparecerá de Inicio, pero el historial se conserva.")) return;
    const { error } = await supabase().from("routines").update({ archived_at: new Date().toISOString() }).eq("id", id);
    if (error) return alert(`No se pudo archivar: ${error.message}`);
    router.replace("/ajustes/rutinas");
  }

  const back = (
    <Link href="/ajustes/rutinas" className="mb-1 inline-block text-sm text-accent">
      ‹ Rutinas
    </Link>
  );

  return (
    <>
      <PageHeader title={routine?.name || "Rutina"} back={back} />
      {error && <ErrorBox message={error} />}
      {(!routine || !items) && !error && <Spinner />}
      {routine && items && (
        <div className="space-y-4 px-4">
          <Card className="space-y-3">
            <Field label="Nombre">
              <input
                className={inputClass}
                value={routine.name}
                onChange={(e) => {
                  setDirty(true);
                  setRoutine({ ...routine, name: e.target.value });
                }}
              />
            </Field>
            <Field label="Descripción">
              <input
                className={inputClass}
                value={routine.description ?? ""}
                onChange={(e) => {
                  setDirty(true);
                  setRoutine({ ...routine, description: e.target.value });
                }}
              />
            </Field>
            <div>
              <div className="mb-1 text-sm text-muted">Días que toca</div>
              <div className="flex gap-1.5">
                {WEEKDAY_SHORT.map((d, i) => {
                  const on = routine.weekdays.includes(i + 1);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(i + 1)}
                      className={`h-11 flex-1 rounded-xl border text-sm font-bold ${
                        on ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface-2 text-muted"
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
            <Button variant="primary" className="w-full" disabled={!dirty} onClick={saveRoutine}>
              {dirty ? "Guardar cambios" : "Guardado"}
            </Button>
          </Card>

          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">Ejercicios</h2>
            <div className="space-y-2">
              {items.map((it, i) => (
                <Card key={it.id} className="p-2">
                  <div className="flex items-center gap-2">
                    <button
                      className="min-w-0 flex-1 rounded-2xl p-2 text-left active:bg-surface-2"
                      onClick={() => setExpanded(expanded === it.id ? null : it.id)}
                    >
                      <div className="font-semibold leading-tight">
                        {i + 1}. {it.exercise.name}
                      </div>
                      <div className="text-xs text-muted">
                        {it.working_sets} series{it.last_set_dropset && " (última dropset)"}
                      </div>
                    </button>
                    <div className="flex flex-col gap-1">
                      <button onClick={() => move(i, -1)} disabled={i === 0} className="h-9 w-11 rounded-xl bg-surface-2 disabled:opacity-30" aria-label="Subir">
                        ↑
                      </button>
                      <button
                        onClick={() => move(i, 1)}
                        disabled={i === items.length - 1}
                        className="h-9 w-11 rounded-xl bg-surface-2 disabled:opacity-30"
                        aria-label="Bajar"
                      >
                        ↓
                      </button>
                    </div>
                  </div>
                  {expanded === it.id && <ItemEditor item={it} onChange={(v) => updateItem(it.id, v)} onRemove={() => removeItem(it)} />}
                </Card>
              ))}
            </div>
            <Button className="mt-3 w-full" onClick={() => setPicking(true)}>
              + Añadir ejercicio
            </Button>
          </section>

          <Button variant="danger" className="w-full" onClick={archive}>
            Archivar rutina
          </Button>
        </div>
      )}

      <Sheet open={picking} onClose={() => setPicking(false)} title="Añadir ejercicio">
        <ul className="divide-y divide-line">
          {allExercises.map((ex) => (
            <li key={ex.id}>
              <button className="w-full py-3 text-left active:bg-surface-2" onClick={() => addExercise(ex)}>
                {ex.name}
              </button>
            </li>
          ))}
        </ul>
        <Link href="/ajustes/ejercicios/nuevo" className="mt-3 block">
          <Button className="w-full">Crear ejercicio nuevo</Button>
        </Link>
      </Sheet>
    </>
  );
}

function MiniStepper({ label, value, onChange, min = 0, max = 10 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div>
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div className="flex items-center gap-2">
        <button className="h-11 w-11 rounded-xl bg-surface-2 text-xl" onClick={() => onChange(Math.max(min, value - 1))}>
          −
        </button>
        <span className="tabular w-6 text-center text-lg font-bold">{value}</span>
        <button className="h-11 w-11 rounded-xl bg-surface-2 text-xl" onClick={() => onChange(Math.min(max, value + 1))}>
          +
        </button>
      </div>
    </div>
  );
}

function ItemEditor({
  item,
  onChange,
  onRemove,
}: {
  item: Item;
  onChange: (v: Partial<RoutineExercise>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-3 border-t border-line p-2 pt-3">
      <div className="flex flex-wrap gap-4">
        <MiniStepper label="Series" value={item.working_sets} min={1} onChange={(n) => onChange({ working_sets: n })} />
      </div>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-accent)]"
          checked={item.last_set_dropset}
          onChange={(e) => onChange({ last_set_dropset: e.target.checked })}
        />
        <span>Última serie en dropset</span>
      </label>
      <Field label="Descanso en esta rutina (segundos)" hint="Vacío = el del ejercicio o el de Ajustes.">
        <input
          className={inputClass}
          inputMode="numeric"
          defaultValue={item.rest_seconds ?? ""}
          onBlur={(e) => onChange({ rest_seconds: e.target.value === "" ? null : Number(e.target.value) || 0 })}
        />
      </Field>
      <Field label="Nota">
        <input
          className={inputClass}
          defaultValue={item.notes ?? ""}
          onBlur={(e) => onChange({ notes: e.target.value.trim() || null })}
        />
      </Field>
      <div className="flex gap-2">
        <Link href={`/ajustes/ejercicios/${item.exercise_id}`} className="flex-1">
          <Button size="sm" className="w-full">
            Editar ejercicio
          </Button>
        </Link>
        <Button size="sm" variant="danger" className="flex-1" onClick={onRemove}>
          Quitar
        </Button>
      </div>
    </div>
  );
}
