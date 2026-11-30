"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Chips, ErrorBox, Field, PageHeader, Spinner, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_RANGES, normExercise } from "@/lib/data";
import { fmtKg, parseDecimal } from "@/lib/format";
import type { Category, Exercise, LoadType, Muscle, RepRange } from "@/lib/types";

type Form = Omit<Exercise, "id" | "archived_at">;

const EMPTY: Form = {
  name: "",
  primary_muscle_id: 0,
  category: "isolation",
  load_type: "total",
  weight_increment: 2.5,
  weight_steps: null,
  rep_ranges: DEFAULT_RANGES.isolation,
  rest_seconds: null,
  notes: null,
};

function parseSteps(text: string): number[] | null {
  const nums = text
    .split(/[\s;→/]+/)
    .map((t) => parseDecimal(t))
    .filter((n): n is number => n !== null && n > 0);
  return nums.length > 0 ? [...new Set(nums)].sort((a, b) => a - b) : null;
}

export default function ExerciseEditPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "nuevo";
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(isNew ? EMPTY : null);
  const [archivedAt, setArchivedAt] = useState<string | null>(null);
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [stepsText, setStepsText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const db = supabase();
    void db
      .from("muscles")
      .select("*")
      .order("position")
      .then(({ data }) => {
        setMuscles((data as Muscle[]) ?? []);
        if (isNew && data?.[0]) setForm((f) => (f && !f.primary_muscle_id ? { ...f, primary_muscle_id: data[0].id } : f));
      });
    if (!isNew) {
      void db
        .from("exercises")
        .select("*")
        .eq("id", id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error || !data) return setError(error?.message ?? "Ejercicio no encontrado.");
          const ex = normExercise(data);
          const { id: _id, archived_at, ...rest } = ex;
          void _id;
          setForm(rest);
          setArchivedAt(archived_at);
          setStepsText(ex.weight_steps?.map(fmtKg).join(" ") ?? "");
        });
    }
  }, [id, isNew]);

  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f!, ...p }));

  async function save() {
    if (!form) return;
    if (!form.name.trim()) return alert("Pon un nombre.");
    const badRange = form.rep_ranges.findIndex(([a, b]) => !(a >= 1 && b <= 100 && a <= b));
    if (badRange >= 0) return alert(`Revisa el rango de la serie ${badRange + 1}: el mínimo debe ser ≤ que el máximo.`);
    setSaving(true);
    const row = { ...form, name: form.name.trim(), weight_steps: parseSteps(stepsText), notes: form.notes?.trim() || null };
    const db = supabase();
    const { error } = isNew ? await db.from("exercises").insert(row) : await db.from("exercises").update(row).eq("id", id);
    setSaving(false);
    if (error) return alert(`No se pudo guardar: ${error.message}`);
    router.replace("/ajustes/ejercicios");
  }

  async function toggleArchive() {
    const next = archivedAt ? null : new Date().toISOString();
    const { error } = await supabase().from("exercises").update({ archived_at: next }).eq("id", id);
    if (error) return alert(`No se pudo actualizar: ${error.message}`);
    setArchivedAt(next);
  }

  const back = (
    <Link href="/ajustes/ejercicios" className="mb-1 inline-block text-sm text-accent">
      ‹ Ejercicios
    </Link>
  );

  return (
    <>
      <PageHeader title={isNew ? "Nuevo ejercicio" : "Editar ejercicio"} back={back} />
      {error && <ErrorBox message={error} />}
      {!form && !error && <Spinner />}
      {form && (
        <div className="space-y-4 px-4">
          <Card className="space-y-4">
            <Field label="Nombre">
              <input className={inputClass} value={form.name} onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            <Field label="Músculo principal">
              <select
                className={inputClass}
                value={form.primary_muscle_id}
                onChange={(e) => patch({ primary_muscle_id: Number(e.target.value) })}
              >
                {muscles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <div>
              <div className="mb-1 text-sm text-muted">Tipo</div>
              <Chips<Category>
                options={[
                  { value: "compound", label: "Básico" },
                  { value: "isolation", label: "Aislamiento" },
                ]}
                value={form.category}
                onChange={(v) => patch({ category: v, rep_ranges: DEFAULT_RANGES[v] })}
              />
              <p className="mt-1 text-xs text-muted">
                Decide el descanso por defecto. Al cambiarlo se ponen sus rangos típicos.
              </p>
            </div>
            <RangesEditor ranges={form.rep_ranges} onChange={(rep_ranges) => patch({ rep_ranges })} />
            <div>
              <div className="mb-1 text-sm text-muted">El peso se apunta</div>
              <Chips<LoadType>
                options={[
                  { value: "total", label: "Total" },
                  { value: "per_side", label: "Por lado" },
                ]}
                value={form.load_type}
                onChange={(v) => patch({ load_type: v })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Incremento (kg)">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  defaultValue={fmtKg(form.weight_increment)}
                  onBlur={(e) => patch({ weight_increment: parseDecimal(e.target.value) ?? form.weight_increment })}
                />
              </Field>
            </div>
            <Field label="Pesos de la pila (opcional)" hint="Separados por espacios, p. ej. 45 52 59 66 73. Si los pones, + y − saltan entre ellos.">
              <input className={inputClass} value={stepsText} onChange={(e) => setStepsText(e.target.value)} />
            </Field>
            <Field label="Descanso propio (segundos)" hint="Vacío = el de Ajustes (básicos o aislamiento).">
              <input
                className={inputClass}
                inputMode="numeric"
                value={form.rest_seconds ?? ""}
                onChange={(e) => patch({ rest_seconds: e.target.value === "" ? null : Number(e.target.value) || 0 })}
              />
            </Field>
            <Field label="Notas">
              <textarea
                className={`${inputClass} h-24 py-3`}
                value={form.notes ?? ""}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </Field>
            <Button variant="primary" size="lg" className="w-full" disabled={saving} onClick={save}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </Card>
          {!isNew && (
            <Button variant={archivedAt ? "secondary" : "danger"} className="w-full" onClick={toggleArchive}>
              {archivedAt ? "Desarchivar" : "Archivar (se conserva el historial)"}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** Rango de reps de cada serie de la pirámide ascendente (S1, S2, S3…). */
function RangesEditor({ ranges, onChange }: { ranges: RepRange[]; onChange: (r: RepRange[]) => void }) {
  const set = (i: number, k: 0 | 1, v: string) => {
    const n = Math.max(0, Math.min(100, Number(v) || 0));
    onChange(ranges.map((r, j) => (j === i ? ((k === 0 ? [n, r[1]] : [r[0], n]) as RepRange) : r)));
  };
  return (
    <div>
      <div className="mb-1 text-sm text-muted">Rango de reps por serie</div>
      <div className="space-y-2">
        {ranges.map(([a, b], i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-8 text-sm font-bold text-accent">S{i + 1}</span>
            <input
              className={`${inputClass} w-20 text-center`}
              inputMode="numeric"
              aria-label={`Mínimo serie ${i + 1}`}
              value={a || ""}
              onChange={(e) => set(i, 0, e.target.value)}
            />
            <span className="text-muted">–</span>
            <input
              className={`${inputClass} w-20 text-center`}
              inputMode="numeric"
              aria-label={`Máximo serie ${i + 1}`}
              value={b || ""}
              onChange={(e) => set(i, 1, e.target.value)}
            />
            <span className="text-sm text-muted">reps</span>
            {ranges.length > 1 && i === ranges.length - 1 && (
              <button
                type="button"
                className="ml-auto h-10 w-10 rounded-xl bg-surface-2 text-muted"
                aria-label="Quitar serie"
                onClick={() => onChange(ranges.slice(0, -1))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {ranges.length < 10 && (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          onClick={() => onChange([...ranges, ranges[ranges.length - 1] ?? [8, 12]])}
        >
          + Añadir rango
        </Button>
      )}
      <p className="mt-1 text-xs text-muted">
        Si la rutina tiene más series que rangos, las de sobra usan el último. El dropset no lleva rango.
      </p>
    </div>
  );
}
