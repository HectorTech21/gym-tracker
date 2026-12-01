/** Kilos movidos y 1RM estimado. Funciones puras. */
import type { SetType } from "../types";

export interface VolumeSet {
  set_type: SetType;
  weight: number;
  reps: number;
  is_per_side: boolean;
}

/** Máximo de reps para estimar 1RM (Epley pierde precisión con más). */
export const E1RM_MAX_REPS = 12;

/** 1RM estimado (Epley): peso × (1 + reps / 30). Null fuera de 1–12 reps. */
export function e1rmOf(weight: number, reps: number): number | null {
  if (reps < 1 || reps > E1RM_MAX_REPS) return null;
  return Math.round(weight * (1 + reps / 30) * 100) / 100;
}

/** ¿Cuenta como serie de trabajo? (efectivas y dropsets; los calentamientos antiguos no). */
export const isWorkSet = (s: { set_type: SetType }) => s.set_type === "effective" || s.set_type === "dropset";

/** Kilos de una serie: peso × reps, ×2 si el peso se apunta por lado. */
export function setVolume(s: VolumeSet): number {
  if (!isWorkSet(s)) return 0;
  return s.weight * s.reps * (s.is_per_side ? 2 : 1);
}

export function sessionTotals(sets: VolumeSet[]): { sets: number; volume: number } {
  const work = sets.filter(isWorkSet);
  return {
    sets: work.length,
    volume: Math.round(work.reduce((a, s) => a + setVolume(s), 0) * 100) / 100,
  };
}
