/** Resumen de una sesión. Función pura (sirve para el resumen al terminar y para Historial). */
import { sessionRecords, type Best, type RecordKind } from "./records";
import { sessionTotals, type VolumeSet } from "./volume";

export interface PreviousTotals {
  session_id: string;
  performed_on: string;
  sets: number;
  volume: number;
}

export interface SummaryRecord {
  exercise: string;
  setNumber: number;
  weight: number;
  reps: number;
  e1rm: number | null;
  kinds: RecordKind[];
  /** Peso apuntado por lado (opcional: resúmenes guardados antes no lo tienen). */
  perSide?: boolean;
}

export interface SessionSummaryData {
  sessionId: string;
  routineName: string;
  performedOn: string;
  durationSec: number | null;
  /** La duración sale de la primera a la última serie (sesión sin ended_at). Opcional: resúmenes antiguos no lo tienen. */
  durationFromSets?: boolean;
  /** La sesión tiene ended_at. Opcional por los resúmenes guardados antes. */
  finished?: boolean;
  sets: number;
  volume: number;
  records: SummaryRecord[];
  previous: { performedOn: string; sets: number; volume: number } | null;
  delta: { sets: number; volume: number } | null;
}

export interface SummaryInput {
  session: { id: string; routine_name: string | null; performed_on: string; started_at: string; ended_at: string | null };
  sets: (VolumeSet & { exercise_id: string; set_index: number; created_at?: string })[];
  exerciseNames: Record<string, string>;
  /** Mejores marcas ANTES de esta sesión. */
  bests: Record<string, Best>;
  previous: PreviousTotals | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildSummary(input: SummaryInput): SessionSummaryData {
  const { session, sets, exerciseNames, bests, previous } = input;
  const totals = sessionTotals(sets);
  const MAX = 5 * 3600; // más de 5 h: entreno olvidado y cerrado tarde → no es real
  let durationSec: number | null = null;
  let durationFromSets = false;
  if (session.ended_at) {
    const raw = (Date.parse(session.ended_at) - Date.parse(session.started_at)) / 1000;
    if (Number.isFinite(raw) && raw > 0 && raw < MAX) durationSec = Math.round(raw);
  } else {
    // Sin ended_at: de la primera a la última serie. Por debajo de 5 min no es creíble
    // (p. ej. series recuperadas de la cola, que llevan la hora en que se subieron).
    const times = sets.map((s) => Date.parse(String(s.created_at ?? ""))).filter((t) => !Number.isNaN(t));
    if (times.length >= 2) {
      const raw = (Math.max(...times) - Math.min(...times)) / 1000;
      if (raw >= 5 * 60 && raw < MAX) {
        durationSec = Math.round(raw);
        durationFromSets = true;
      }
    }
  }

  const records = sessionRecords(sets, bests).map((r) => ({
    exercise: exerciseNames[r.exercise_id] ?? "Ejercicio",
    setNumber: r.setNumber,
    weight: r.weight,
    reps: r.reps,
    e1rm: r.e1rm,
    kinds: r.kinds,
    perSide: r.perSide,
  }));

  return {
    sessionId: session.id,
    routineName: session.routine_name ?? "Entreno",
    performedOn: session.performed_on,
    durationSec,
    durationFromSets,
    finished: Boolean(session.ended_at),
    sets: totals.sets,
    volume: totals.volume,
    records,
    previous: previous ? { performedOn: previous.performed_on, sets: previous.sets, volume: previous.volume } : null,
    delta: previous ? { sets: totals.sets - previous.sets, volume: round2(totals.volume - previous.volume) } : null,
  };
}
