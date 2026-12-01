/**
 * Reconstrucción de una sesión (workout_sessions) que falta en el servidor, a partir
 * de lo que hay en el propio dispositivo: la cola, la sesión activa y las copias
 * offline de las rutinas. SOLO LEE localStorage: nunca escribe ni borra nada.
 *
 * El user_id no se envía: lo pone Postgres (default auth.uid()), así que la sesión
 * se crea para el mismo usuario que ha iniciado sesión y que es dueño de las series.
 */
import { localDateISO } from "./format";

/** Forma mínima de una operación de la cola que necesitamos leer. */
export interface QueueLikeOp {
  kind: string;
  table: string;
  id?: string;
  row?: Record<string, unknown>;
  values?: Record<string, unknown>;
}

export interface RecoveredSession {
  id: string;
  routine_id: string | null;
  routine_name: string;
  performed_on: string;
  started_at: string;
}

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function allKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
  } catch {
    /* sin almacenamiento */
  }
  return keys;
}

/** Series (upserts de workout_sets) de una sesión en las operaciones dadas. */
export function setsOfSession(ops: QueueLikeOp[], sessionId: string): Record<string, unknown>[] {
  return ops
    .filter((op) => op.kind === "upsert" && op.table === "workout_sets" && op.row?.session_id === sessionId)
    .map((op) => op.row!);
}

/**
 * Rutina más probable: la copia offline (gt.routine.<id>) que contiene más
 * ejercicios de esas series. Devuelve id y nombre si se puede saber.
 */
export function inferRoutine(exerciseIds: string[]): { id: string; name: string | null } | null {
  if (exerciseIds.length === 0) return null;
  const wanted = new Set(exerciseIds);
  let best: { id: string; score: number } | null = null;
  for (const key of allKeys()) {
    if (!key.startsWith("gt.routine.")) continue;
    const bundle = readJSON<{ items?: { exercise_id?: string }[] }>(key);
    const ids = new Set((bundle?.items ?? []).map((i) => i.exercise_id));
    const score = [...wanted].filter((id) => ids.has(id)).length;
    if (score > 0 && (!best || score > best.score)) best = { id: key.slice("gt.routine.".length), score };
  }
  if (!best) return null;
  const routines = readJSON<{ id: string; name: string }[]>("gt.routines") ?? [];
  return { id: best.id, name: routines.find((r) => r.id === best!.id)?.name ?? null };
}

/**
 * Construye la fila de la sesión que falta.
 * - Si es la sesión activa guardada en el móvil, se usan sus datos tal cual.
 * - Si no: rutina deducida por los ejercicios; hora de inicio = la más temprana
 *   conocida (created_at de las series, fin del entreno o momento del rechazo);
 *   si no hay ninguna, ahora.
 */
export function buildRecoveredSession(
  sessionId: string,
  ops: QueueLikeOp[],
  extraTimes: number[] = [],
  now = new Date(),
): RecoveredSession {
  const active = readJSON<RecoveredSession & { id: string }>("gt.activeSession");
  if (active?.id === sessionId && active.performed_on && active.started_at) {
    return {
      id: sessionId,
      routine_id: active.routine_id ?? null,
      routine_name: active.routine_name ?? "Entreno recuperado",
      performed_on: active.performed_on,
      started_at: active.started_at,
    };
  }

  const sets = setsOfSession(ops, sessionId);
  const times: number[] = [...extraTimes];
  for (const s of sets) {
    const t = Date.parse(String(s.created_at ?? ""));
    if (!Number.isNaN(t)) times.push(t);
  }
  for (const op of ops) {
    if (op.kind === "update" && op.table === "workout_sessions" && op.id === sessionId) {
      const t = Date.parse(String(op.values?.ended_at ?? ""));
      if (!Number.isNaN(t)) times.push(t);
    }
  }
  const start = times.length > 0 ? new Date(Math.min(...times)) : now;
  const routine = inferRoutine([...new Set(sets.map((s) => String(s.exercise_id)))]);
  return {
    id: sessionId,
    routine_id: routine?.id ?? null,
    routine_name: routine?.name ?? "Entreno recuperado",
    performed_on: localDateISO(start),
    started_at: start.toISOString(),
  };
}

export interface LocalSession {
  id: string;
  routine_name: string;
  performed_on: string;
  /** Series de esa sesión que hay en la cola (pendientes + rechazadas). */
  sets: number;
  rejected: number;
}

/**
 * Entrenos que aparecen en la cola del móvil (pendientes o rechazados): los datos
 * del propio upsert de la sesión si está en la cola; si no, reconstruidos.
 */
export function localSessions(pending: QueueLikeOp[], rejected: QueueLikeOp[]): LocalSession[] {
  const all = [...pending, ...rejected];
  const ids = new Set<string>();
  for (const op of all) {
    if (op.table === "workout_sessions" && op.kind === "upsert" && op.row?.id) ids.add(String(op.row.id));
    if (op.table === "workout_sets" && op.kind === "upsert" && op.row?.session_id) ids.add(String(op.row.session_id));
    if (op.table === "workout_sessions" && op.kind === "update" && op.id) ids.add(op.id);
  }
  return [...ids].map((id) => {
    const own = all.find((op) => op.table === "workout_sessions" && op.kind === "upsert" && op.row?.id === id)?.row;
    const info = own?.performed_on ? own : buildRecoveredSession(id, all);
    return {
      id,
      routine_name: String(info.routine_name ?? "Entreno"),
      performed_on: String(info.performed_on),
      sets: setsOfSession(all, id).length,
      rejected: setsOfSession(rejected, id).length,
    };
  });
}
