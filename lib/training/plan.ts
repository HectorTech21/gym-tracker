/**
 * Plan de series del día para un ejercicio, con sugerencias por doble progresión.
 *
 * Metodología (pirámide ascendente, sin calentamientos en la app):
 * - Cada serie tiene su propio rango de reps (exercise.rep_ranges), y el peso sube
 *   de una serie a la siguiente. Básicos: 10–12, 6–8, 4–6. Aislamiento: 12–15, 10–12, 8–10.
 * - Si la rutina tiene más series que rangos, las de sobra usan el último rango.
 * - La última serie puede ser un dropset (sin rango).
 * - Doble progresión POR SERIE: cada serie se compara con la misma serie de la última
 *   sesión. Si llegó al tope de su rango → subir un incremento de peso y volver al mínimo
 *   de reps; si no → mismo peso, +1 rep.
 * - Sin historial de esa serie → sin sugerencia (la apuntas tú).
 */
import type { LoadConfig } from "./weights";
import { stepUp } from "./weights";
import type { RepRange, SetType } from "../types";

export interface PlanExercise extends LoadConfig {
  rep_ranges: RepRange[];
}

export interface PlanRoutineItem {
  working_sets: number;
  last_set_dropset: boolean;
}

export interface SimpleSet {
  set_type: SetType;
  weight: number;
  reps: number;
}

export type SuggestionReason =
  | "up" // tope del rango alcanzado → más peso
  | "rep" // mismo peso, una rep más
  | "hold"; // dropset: repetir lo de la última vez

export interface Suggestion {
  weight: number;
  reps: number;
  reason: SuggestionReason;
}

export type PlannedType = "effective" | "dropset";

export interface PlannedSlot {
  /** Posición en el plan (0, 1, 2…). */
  index: number;
  type: PlannedType;
  /** Índice dentro de su tipo: n.º de serie efectiva, o 0 para el dropset. */
  groupIndex: number;
  repMin: number | null;
  repMax: number | null;
  /** Lo que se hizo en esta misma serie la última vez. */
  last: SimpleSet | null;
  suggestion: Suggestion | null;
}

/** Rango de la serie efectiva i (las que sobran repiten el último rango). */
export function repRange(ex: PlanExercise, i: number): RepRange {
  const ranges = ex.rep_ranges.length > 0 ? ex.rep_ranges : [[8, 12] as RepRange];
  return ranges[Math.min(i, ranges.length - 1)];
}

/** Doble progresión sobre una serie anterior. */
export function doubleProgression(
  last: { weight: number; reps: number },
  range: RepRange,
  cfg: LoadConfig,
): Suggestion {
  const [min, max] = range;
  if (last.reps >= max) {
    return { weight: stepUp(last.weight, cfg), reps: min, reason: "up" };
  }
  return { weight: last.weight, reps: Math.max(last.reps + 1, min), reason: "rep" };
}

/** Series que cuentan para el plan, en orden (los calentamientos antiguos se ignoran). */
export function splitByType(sets: SimpleSet[]) {
  return {
    effective: sets.filter((s) => s.set_type === "effective"),
    dropset: sets.filter((s) => s.set_type === "dropset"),
  };
}

export function buildPlan(ex: PlanExercise, item: PlanRoutineItem, lastSession: SimpleSet[]): PlannedSlot[] {
  const last = splitByType(lastSession);
  const total = Math.max(1, item.working_sets);
  const nEffective = item.last_set_dropset ? total - 1 : total;
  const slots: PlannedSlot[] = [];

  for (let i = 0; i < nEffective; i++) {
    const range = repRange(ex, i);
    const prev = last.effective[i] ?? null;
    slots.push({
      index: slots.length,
      type: "effective",
      groupIndex: i,
      repMin: range[0],
      repMax: range[1],
      last: prev,
      suggestion: prev ? doubleProgression(prev, range, ex) : null,
    });
  }

  if (item.last_set_dropset) {
    const prev = last.dropset[0] ?? null;
    slots.push({
      index: slots.length,
      type: "dropset",
      groupIndex: 0,
      repMin: null,
      repMax: null,
      last: prev,
      suggestion: prev ? { weight: prev.weight, reps: prev.reps, reason: "hold" } : null,
    });
  }

  return slots;
}

/** Texto de los rangos para mostrar: "10–12 · 6–8 · 4–6". */
export function rangesLabel(ranges: RepRange[]): string {
  return ranges.map(([a, b]) => `${a}–${b}`).join(" · ");
}

export function reasonLabel(r: SuggestionReason): string {
  switch (r) {
    case "up":
      return "Tope alcanzado: sube peso";
    case "rep":
      return "Mismo peso, +1 rep";
    case "hold":
      return "Como la última vez";
  }
}
