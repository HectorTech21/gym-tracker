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
  sets: number;
  volume: number;
  records: SummaryRecord[];
  previous: { performedOn: string; sets: number; volume: number } | null;
  delta: { sets: number; volume: number } | null;
}

export interface SummaryInput {
  session: { id: string; routine_name: string | null; performed_on: string; started_at: string; ended_at: string | null };
  sets: (VolumeSet & { exercise_id: string; set_index: number })[];
  exerciseNames: Record<string, string>;
  /** Mejores marcas ANTES de esta sesión. */
  bests: Record<string, Best>;
  previous: PreviousTotals | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildSummary(input: SummaryInput): SessionSummaryData {
  const { session, sets, exerciseNames, bests, previous } = input;
  const totals = sessionTotals(sets);
  const start = Date.parse(session.started_at);
  const end = session.ended_at ? Date.parse(session.ended_at) : NaN;
  const raw = (end - start) / 1000;
  // Duración solo si es creíble (entrenos olvidados y cerrados días después: no).
  const durationSec = Number.isFinite(raw) && raw > 0 && raw < 5 * 3600 ? Math.round(raw) : null;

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
    sets: totals.sets,
    volume: totals.volume,
    records,
    previous: previous ? { performedOn: previous.performed_on, sets: previous.sets, volume: previous.volume } : null,
    delta: previous ? { sets: totals.sets - previous.sets, volume: round2(totals.volume - previous.volume) } : null,
  };
}
