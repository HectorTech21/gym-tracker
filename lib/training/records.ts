/**
 * Récords por ejercicio. Funciones puras.
 *
 * Una serie es récord si:
 * - es una serie EFECTIVA con al menos 1 rep (los dropsets no cuentan), y
 * - el ejercicio tiene al menos una sesión anterior TERMINADA, y
 * - (a) pesa más que nunca en ese ejercicio (cualquier nº de reps), o
 *   (b) su 1RM estimado (Epley, solo series de 1–12 reps) supera el mejor de siempre.
 * "Nunca / de siempre" incluye las series anteriores de la misma sesión.
 */
import { e1rmOf } from "./volume";
import type { SetType } from "../types";

/** Mejores marcas de un ejercicio en sesiones terminadas anteriores. */
export interface Best {
  max_weight: number | null;
  max_e1rm: number | null;
  finished_sessions: number;
}

export type RecordKind = "weight" | "e1rm";

export interface RecordHit {
  kinds: RecordKind[];
  weight: number;
  reps: number;
  e1rm: number | null;
}

interface RecSet {
  set_type: SetType;
  weight: number;
  reps: number;
  is_per_side?: boolean;
}

const EPS = 1e-6;

export function checkRecord(set: RecSet, best: Best | undefined, earlierToday: RecSet[] = []): RecordHit | null {
  if (set.set_type !== "effective" || set.reps < 1) return null;
  if (!best || best.finished_sessions < 1) return null; // primera vez: nunca hay récord

  const prior = earlierToday.filter((s) => s.set_type === "effective" && s.reps >= 1);
  const refWeight = Math.max(best.max_weight ?? -Infinity, ...prior.map((s) => s.weight));
  const priorE1rm = prior.map((s) => e1rmOf(s.weight, s.reps)).filter((x): x is number => x !== null);
  const refE1rm = Math.max(best.max_e1rm ?? -Infinity, ...priorE1rm);

  const kinds: RecordKind[] = [];
  if (Number.isFinite(refWeight) && set.weight > refWeight + EPS) kinds.push("weight");
  const e1rm = e1rmOf(set.weight, set.reps);
  // Sin un 1RM previo con el que comparar, no hay récord de 1RM.
  if (e1rm !== null && Number.isFinite(refE1rm) && e1rm > refE1rm + EPS) kinds.push("e1rm");

  return kinds.length > 0 ? { kinds, weight: set.weight, reps: set.reps, e1rm } : null;
}

export interface SessionRecord extends RecordHit {
  exercise_id: string;
  /** Nº de serie efectiva dentro del ejercicio en esa sesión (1, 2, 3…). */
  setNumber: number;
  perSide: boolean;
}

/** Récords de una sesión completa, recorriendo las series en orden. */
export function sessionRecords(
  sets: (RecSet & { exercise_id: string; set_index: number })[],
  bests: Record<string, Best>,
): SessionRecord[] {
  const out: SessionRecord[] = [];
  const byExercise = new Map<string, (RecSet & { set_index: number })[]>();
  for (const s of sets) byExercise.set(s.exercise_id, [...(byExercise.get(s.exercise_id) ?? []), s]);
  for (const [exerciseId, list] of byExercise) {
    const ordered = [...list].sort((a, b) => a.set_index - b.set_index);
    let effectiveNo = 0;
    ordered.forEach((s, i) => {
      if (s.set_type === "effective") effectiveNo++;
      const hit = checkRecord(s, bests[exerciseId], ordered.slice(0, i));
      if (hit) out.push({ ...hit, exercise_id: exerciseId, setNumber: effectiveNo, perSide: Boolean(s.is_per_side) });
    });
  }
  return out;
}

/** Actualiza las mejores marcas con las series de una sesión que se acaba de terminar. */
export function mergeBests(
  bests: Record<string, Best>,
  sets: (RecSet & { exercise_id: string })[],
): Record<string, Best> {
  const next = { ...bests };
  const touched = new Set<string>();
  for (const s of sets) {
    if (s.set_type !== "effective" || s.reps < 1) continue;
    const b = next[s.exercise_id] ?? { max_weight: null, max_e1rm: null, finished_sessions: 0 };
    const e = e1rmOf(s.weight, s.reps);
    next[s.exercise_id] = {
      max_weight: Math.max(b.max_weight ?? -Infinity, s.weight),
      max_e1rm: e === null ? b.max_e1rm : Math.max(b.max_e1rm ?? -Infinity, e),
      finished_sessions: b.finished_sessions,
    };
    touched.add(s.exercise_id);
  }
  for (const id of touched) next[id] = { ...next[id], finished_sessions: next[id].finished_sessions + 1 };
  return next;
}
