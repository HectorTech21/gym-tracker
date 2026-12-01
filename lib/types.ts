export type LoadType = "per_side" | "total";
export type Category = "compound" | "isolation";
/** "warmup" solo existe en datos antiguos: la app ya no crea calentamientos. */
export type SetType = "warmup" | "effective" | "dropset";
/** Rango de reps [mín, máx] de una serie. */
export type RepRange = [number, number];

export interface Muscle {
  id: number;
  slug: string;
  name: string;
  muscle_group: string;
  position: number;
}

export interface UserSettings {
  user_id: string;
  rest_compound_s: number;
  rest_isolation_s: number;
  bw_target_min: number;
  bw_target_max: number;
  bw_rate_min: number;
  bw_rate_max: number;
  /** Nombre para el saludo de Inicio (migración 0003). */
  display_name: string | null;
}

export interface Exercise {
  id: string;
  name: string;
  primary_muscle_id: number;
  category: Category;
  load_type: LoadType;
  weight_increment: number;
  weight_steps: number[] | null;
  /** Rango de cada serie, en orden (pirámide ascendente). */
  rep_ranges: RepRange[];
  rest_seconds: number | null;
  notes: string | null;
  archived_at: string | null;
}

export interface Routine {
  id: string;
  name: string;
  description: string | null;
  weekdays: number[];
  position: number;
  archived_at: string | null;
}

export interface RoutineExercise {
  id: string;
  routine_id: string;
  exercise_id: string;
  position: number;
  working_sets: number;
  last_set_dropset: boolean;
  rest_seconds: number | null;
  notes: string | null;
}

export interface WorkoutSession {
  id: string;
  routine_id: string | null;
  routine_name: string | null;
  performed_on: string; // YYYY-MM-DD
  started_at: string;
  ended_at: string | null;
  notes: string | null;
}

export interface WorkoutSet {
  id: string;
  session_id: string;
  exercise_id: string;
  set_index: number;
  set_type: SetType;
  weight: number;
  reps: number;
  rir: number | null;
  is_per_side: boolean;
  created_at?: string;
}

export interface LastSet {
  exercise_id: string;
  session_id: string;
  performed_on: string;
  set_index: number;
  set_type: SetType;
  weight: number;
  reps: number;
  rir: number | null;
}

export interface BodyWeight {
  id: string;
  measured_on: string;
  weight_kg: number;
  fasted: boolean;
  notes: string | null;
}

/** Postgres devuelve numeric como string: normalizamos a number. */
export function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v);
}
