"use client";

/**
 * Lecturas y escrituras de la app. Las del entrenamiento usan el outbox y una
 * copia en localStorage para seguir funcionando con mala cobertura.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase/client";
import { enqueue, getPending, overlay } from "./outbox";
import { localDateISO } from "./format";
import { mergeBests, type Best } from "./training/records";
import { buildSummary, type PreviousTotals, type SessionSummaryData } from "./training/summary";
import { sessionTotals } from "./training/volume";
import type { TrainingSession } from "./training/calendar";
import {
  num,
  type Exercise,
  type LastSet,
  type RepRange,
  type Routine,
  type RoutineExercise,
  type UserSettings,
  type WorkoutSession,
  type WorkoutSet,
} from "./types";

// ---------------------------------------------------------------- cache local
function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignorar */
  }
}
function removeCache(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignorar */
  }
}

/** Lanza un error legible si Supabase devuelve error. */
function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------------------------------------------------------------- normalizadores
export function normExercise(e: Record<string, unknown>): Exercise {
  return {
    ...(e as unknown as Exercise),
    weight_increment: num(e.weight_increment),
    weight_steps: Array.isArray(e.weight_steps) ? (e.weight_steps as unknown[]).map(num) : null,
    rep_ranges: normRepRanges(e.rep_ranges),
  };
}
export const DEFAULT_RANGES: Record<Exercise["category"], RepRange[]> = {
  compound: [
    [10, 12],
    [6, 8],
    [4, 6],
  ],
  isolation: [
    [12, 15],
    [10, 12],
    [8, 10],
  ],
};

function normRepRanges(v: unknown): RepRange[] {
  const arr = Array.isArray(v) ? v : [];
  const ranges = arr
    .filter((p): p is unknown[] => Array.isArray(p) && p.length === 2)
    .map(([a, b]) => [num(a), num(b)] as RepRange);
  return ranges.length > 0 ? ranges : DEFAULT_RANGES.isolation;
}

export function normSet(s: Record<string, unknown>): WorkoutSet {
  return { ...(s as unknown as WorkoutSet), weight: num(s.weight), reps: num(s.reps) };
}
export function normSettings(s: Record<string, unknown> | null): UserSettings | null {
  if (!s) return null;
  return {
    ...(s as unknown as UserSettings),
    bw_target_min: num(s.bw_target_min),
    bw_target_max: num(s.bw_target_max),
    bw_rate_min: num(s.bw_rate_min),
    bw_rate_max: num(s.bw_rate_max),
  };
}

export const DEFAULT_SETTINGS: Omit<UserSettings, "user_id"> = {
  rest_compound_s: 150,
  rest_isolation_s: 90,
  bw_target_min: 80,
  bw_target_max: 85,
  bw_rate_min: 0.25,
  bw_rate_max: 0.5,
  display_name: null,
};

export async function fetchSettings(): Promise<Omit<UserSettings, "user_id">> {
  const data = check(await supabase().from("user_settings").select("*").maybeSingle());
  const s = normSettings(data) ?? DEFAULT_SETTINGS;
  writeCache(NAME_KEY, s.display_name ?? null);
  return s;
}

// Nombre para el saludo, también disponible sin red (clave nueva).
const NAME_KEY = "gt.displayName.v1";
export function cachedDisplayName(): string | null {
  return readCache<string | null>(NAME_KEY);
}
export function rememberDisplayName(name: string | null) {
  writeCache(NAME_KEY, name);
}

// ---------------------------------------------------------------- rutinas
export async function fetchRoutines(): Promise<Routine[]> {
  try {
    const data = check(
      await supabase().from("routines").select("*").is("archived_at", null).order("position").order("created_at"),
    ) as Routine[];
    writeCache("gt.routines", data);
    return data;
  } catch (e) {
    const cached = readCache<Routine[]>("gt.routines");
    if (cached) return cached;
    throw e;
  }
}

// ---------------------------------------------------------------- sesión activa
const ACTIVE_KEY = "gt.activeSession";
const activeListeners = new Set<() => void>();
let activeRaw: string | null | undefined;
let activeParsed: WorkoutSession | null = null;

function notifyActive() {
  activeListeners.forEach((l) => l());
}

export function getActiveSession(): WorkoutSession | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ACTIVE_KEY);
  } catch {
    /* sin almacenamiento */
  }
  if (raw !== activeRaw) {
    activeRaw = raw;
    try {
      activeParsed = raw ? (JSON.parse(raw) as WorkoutSession) : null;
    } catch {
      activeParsed = null;
    }
  }
  return activeParsed;
}

/** Sesión activa guardada en el dispositivo. `undefined` mientras se hidrata. */
export function useActiveSession(): WorkoutSession | null | undefined {
  return useSyncExternalStore(
    (l) => {
      activeListeners.add(l);
      window.addEventListener("storage", l);
      return () => {
        activeListeners.delete(l);
        window.removeEventListener("storage", l);
      };
    },
    getActiveSession,
    () => undefined,
  );
}

export function startSession(routine: Routine): WorkoutSession {
  const session: WorkoutSession = {
    id: crypto.randomUUID(),
    routine_id: routine.id,
    routine_name: routine.name,
    performed_on: localDateISO(),
    started_at: new Date().toISOString(),
    ended_at: null,
    notes: null,
  };
  enqueue({ kind: "upsert", table: "workout_sessions", row: { ...session } });
  writeCache(ACTIVE_KEY, session);
  notifyActive();
  return session;
}

export function resumeSession(session: WorkoutSession) {
  writeCache(ACTIVE_KEY, session);
  notifyActive();
}

/**
 * Da por terminada la sesión. Si se pasan sus series, se actualiza la copia local
 * de "última vez" de cada rutina, para que el siguiente entreno sugiera bien
 * aunque se empiece sin cobertura.
 */
export function finishSession(session: WorkoutSession, sets: WorkoutSet[] = []) {
  enqueue({ kind: "update", table: "workout_sessions", id: session.id, values: { ended_at: new Date().toISOString() } });
  if (sets.length > 0) {
    rememberAsLast(session, sets);
    rememberRecordContext(session, sets);
  }
  removeCache(ACTIVE_KEY);
  removeCache(`gt.workout.${session.id}`);
  notifyActive();
}

function toLastSets(performedOn: string, sets: WorkoutSet[]): LastSet[] {
  return [...sets]
    .sort((a, b) => a.set_index - b.set_index)
    .map((s) => ({
      exercise_id: s.exercise_id,
      session_id: s.session_id,
      performed_on: performedOn,
      set_index: s.set_index,
      set_type: s.set_type,
      weight: s.weight,
      reps: s.reps,
      rir: s.rir,
    }));
}

/** Sustituye en `last` los ejercicios presentes en `newer` (que es más reciente). */
function mergeLast(last: LastSet[], newer: LastSet[]): LastSet[] {
  const ids = new Set(newer.map((s) => s.exercise_id));
  return [...last.filter((s) => !ids.has(s.exercise_id)), ...newer];
}

function rememberAsLast(session: WorkoutSession, sets: WorkoutSet[]) {
  const newer = toLastSets(session.performed_on, sets);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith("gt.routine.")) continue;
      const bundle = readCache<WorkoutBundle>(key);
      if (bundle) writeCache(key, { ...bundle, last: mergeLast(bundle.last, newer) });
    }
  } catch {
    /* ignorar */
  }
}

/**
 * Series de otras sesiones que aún están en la cola sin subir: son más recientes
 * que lo que devuelve el servidor, así que mandan para la "última vez".
 */
function pendingLastSets(excludeSession: string): LastSet[] {
  const sessionDates = new Map<string, string>();
  const bySession = new Map<string, WorkoutSet[]>();
  for (const op of getPending()) {
    if (op.kind !== "upsert") continue;
    if (op.table === "workout_sessions") sessionDates.set(op.row.id as string, op.row.performed_on as string);
    if (op.table === "workout_sets" && op.row.session_id !== excludeSession) {
      const sid = op.row.session_id as string;
      bySession.set(sid, [...(bySession.get(sid) ?? []), normSet(op.row)]);
    }
  }
  // Se aplican en orden de cola: la última sesión pendiente gana.
  let result: LastSet[] = [];
  for (const [sid, sets] of bySession) {
    result = mergeLast(result, toLastSets(sessionDates.get(sid) ?? localDateISO(), sets));
  }
  return result;
}

export function discardActiveSession() {
  removeCache(ACTIVE_KEY);
  notifyActive();
}

// ---------------------------------------------------------------- entrenamiento
export interface WorkoutItem extends RoutineExercise {
  exercise: Exercise;
}

export interface WorkoutBundle {
  items: WorkoutItem[];
  last: LastSet[];
  settings: Omit<UserSettings, "user_id">;
}

/**
 * Datos para la pantalla de entrenamiento. Se guarda una copia por sesión y otra
 * por rutina: la de rutina permite empezar un entreno nuevo sin cobertura.
 */
export async function fetchWorkoutBundle(session: WorkoutSession): Promise<{ bundle: WorkoutBundle; offline: boolean }> {
  if (!session.routine_id) {
    throw new Error("este entreno no tiene rutina asociada (¿se borró la rutina?)");
  }
  const cacheKey = `gt.workout.${session.id}`;
  const routineKey = `gt.routine.${session.routine_id}`;
  try {
    const db = supabase();
    const [itemsRes, settings] = await Promise.all([
      db
        .from("routine_exercises")
        .select("*, exercise:exercises(*)")
        .eq("routine_id", session.routine_id!)
        .order("position"),
      fetchSettings(),
    ]);
    const items = (check(itemsRes) as Record<string, unknown>[]).map((r) => ({
      ...(r as unknown as RoutineExercise),
      exercise: normExercise(r.exercise as Record<string, unknown>),
    }));
    const last = (
      check(
        await db.rpc("last_exercise_sets", {
          p_exercise_ids: [...new Set(items.map((i) => i.exercise_id))],
          p_exclude_session: session.id,
        }),
      ) as Record<string, unknown>[]
    ).map((s) => ({ ...(s as unknown as LastSet), weight: num(s.weight), reps: num(s.reps) }));
    const bundle = { items, last: mergeLast(last, pendingLastSets(session.id)), settings };
    writeCache(cacheKey, bundle);
    writeCache(routineKey, bundle);
    return { bundle, offline: false };
  } catch (e) {
    const raw = readCache<WorkoutBundle>(cacheKey) ?? readCache<WorkoutBundle>(routineKey);
    // Normalizar: la copia puede ser de una versión anterior de la app (p. ej. sin rep_ranges).
    const cached = raw && {
      ...raw,
      items: raw.items.map((i) => ({ ...i, exercise: normExercise(i.exercise as unknown as Record<string, unknown>) })),
    };
    if (cached) {
      writeCache(cacheKey, cached);
      return { bundle: { ...cached, last: mergeLast(cached.last, pendingLastSets(session.id)) }, offline: true };
    }
    throw e;
  }
}

/** Series de una sesión: servidor + pendientes del outbox. */
export async function fetchSessionSets(sessionId: string): Promise<WorkoutSet[]> {
  let rows: WorkoutSet[] = [];
  try {
    rows = (
      check(
        await supabase().from("workout_sets").select("*").eq("session_id", sessionId).order("set_index").order("created_at"),
      ) as Record<string, unknown>[]
    ).map(normSet);
    writeCache(`gt.sets.${sessionId}`, rows);
  } catch {
    rows = readCache<WorkoutSet[]>(`gt.sets.${sessionId}`) ?? [];
  }
  return overlay("workout_sets", rows, (r) => r.session_id === sessionId).map((r) => normSet(r as never));
}

/** Guarda una serie. Lleva created_at del móvil: si algún día hay que recuperarla, se sabe la hora. */
export function saveSet(set: WorkoutSet) {
  enqueue({ kind: "upsert", table: "workout_sets", row: { ...set } });
}

export function deleteSet(id: string) {
  enqueue({ kind: "delete", table: "workout_sets", id });
}

// ---------------------------------------------------------------- récords y resumen
// Claves NUEVAS (no se modifica el formato de ninguna clave existente):
// - gt.bests.v1: { [exercise_id]: Best }  mejores marcas de sesiones terminadas
// - gt.prevtotals.v1.<routine_id>: PreviousTotals  última sesión terminada de esa rutina
// - gt.summary.v1.<session_id>: SessionSummaryData  resumen guardado al terminar
const BESTS_KEY = "gt.bests.v1";
const prevKey = (routineId: string) => `gt.prevtotals.v1.${routineId}`;
const summaryKey = (sessionId: string) => `gt.summary.v1.${sessionId}`;

export interface RecordContext {
  /** Mejores marcas ANTES de la sesión actual. */
  bests: Record<string, Best>;
  /** Totales de la sesión terminada anterior de la misma rutina. */
  previous: PreviousTotals | null;
}

const numOrNull = (v: unknown) => (v === null || v === undefined ? null : num(v));

function maxBest(a: Best | undefined, b: Best | undefined): Best | undefined {
  if (!a) return b;
  if (!b) return a;
  const m = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : Math.max(x, y));
  return {
    max_weight: m(a.max_weight, b.max_weight),
    max_e1rm: m(a.max_e1rm, b.max_e1rm),
    finished_sessions: Math.max(a.finished_sessions, b.finished_sessions),
  };
}

/**
 * Datos para récords y comparación. Del servidor si hay red (y se guardan en el
 * móvil); si no, de la copia local. Nunca lanza: sin datos, no hay récords.
 */
export async function fetchRecordContext(session: WorkoutSession, exerciseIds: string[]): Promise<RecordContext> {
  const cachedBests = readCache<Record<string, Best>>(BESTS_KEY) ?? {};
  const cachedPrevRaw = session.routine_id ? readCache<PreviousTotals>(prevKey(session.routine_id)) : null;
  const cachedPrev = cachedPrevRaw && cachedPrevRaw.session_id !== session.id ? cachedPrevRaw : null;
  try {
    const db = supabase();
    const [b, p] = await Promise.all([
      db.rpc("exercise_bests", { p_exercise_ids: exerciseIds, p_session_id: session.id }),
      session.routine_id
        ? db.rpc("previous_session_totals", { p_routine_id: session.routine_id, p_session_id: session.id })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (b.error) throw new Error(b.error.message);
    const bests = { ...cachedBests };
    for (const row of (b.data ?? []) as Record<string, unknown>[]) {
      const id = String(row.exercise_id);
      const server: Best = {
        max_weight: numOrNull(row.max_weight),
        max_e1rm: numOrNull(row.max_e1rm),
        finished_sessions: num(row.finished_sessions),
      };
      // Máximo con lo local: puede haber sesiones terminadas sin red que aún no se han subido.
      bests[id] = maxBest(server, cachedBests[id])!;
    }
    writeCache(BESTS_KEY, bests);

    let previous = cachedPrev;
    if (!p.error) {
      const row = ((p.data ?? []) as Record<string, unknown>[])[0];
      const server: PreviousTotals | null = row
        ? { session_id: String(row.session_id), performed_on: String(row.performed_on), sets: num(row.sets), volume: num(row.volume) }
        : null;
      // Se queda la más reciente (la local puede ser de un entreno sin subir).
      previous = !server ? cachedPrev : !cachedPrev || server.performed_on >= cachedPrev.performed_on ? server : cachedPrev;
      if (previous && session.routine_id) writeCache(prevKey(session.routine_id), previous);
    }
    return { bests, previous };
  } catch {
    return { bests: cachedBests, previous: cachedPrev };
  }
}

/** Al terminar: incorpora la sesión a las marcas locales y la deja como "anterior" de su rutina. */
function rememberRecordContext(session: WorkoutSession, sets: WorkoutSet[]) {
  writeCache(BESTS_KEY, mergeBests(readCache<Record<string, Best>>(BESTS_KEY) ?? {}, sets));
  if (session.routine_id) {
    writeCache(prevKey(session.routine_id), {
      session_id: session.id,
      performed_on: session.performed_on,
      ...sessionTotals(sets),
    } satisfies PreviousTotals);
  }
}

export function saveSummary(summary: SessionSummaryData) {
  writeCache(summaryKey(summary.sessionId), summary);
}

export function readSummary(sessionId: string): SessionSummaryData | null {
  return readCache<SessionSummaryData>(summaryKey(sessionId));
}

/** Invalida el resumen guardado de UNA sesión (se recalcula al verlo). Solo esa clave. */
export function clearSummary(sessionId: string) {
  removeCache(summaryKey(sessionId));
}

/** Resumen calculado con los datos del servidor (para sesiones sin resumen guardado en el móvil). */
export async function fetchSessionSummary(sessionId: string): Promise<SessionSummaryData> {
  const db = supabase();
  const [s, w] = await Promise.all([
    db.from("workout_sessions").select("*").eq("id", sessionId).maybeSingle(),
    db.from("workout_sets").select("*, exercise:exercises(name)").eq("session_id", sessionId),
  ]);
  if (s.error || w.error) throw new Error((s.error ?? w.error)!.message);
  if (!s.data) throw new Error("Sesión no encontrada.");
  const session = s.data as WorkoutSession;
  const rows = (w.data as Record<string, unknown>[]).map((r) => ({
    ...normSet(r),
    name: String((r.exercise as { name?: string } | null)?.name ?? "Ejercicio"),
  }));
  const exerciseIds = [...new Set(rows.map((r) => r.exercise_id))];
  const ctx = await fetchRecordContextFromServer(session, exerciseIds);
  return buildSummary({
    session,
    sets: rows,
    exerciseNames: Object.fromEntries(rows.map((r) => [r.exercise_id, r.name])),
    bests: ctx.bests,
    previous: ctx.previous,
  });
}

/** Igual que fetchRecordContext pero solo del servidor y sin tocar las copias locales. */
async function fetchRecordContextFromServer(session: WorkoutSession, exerciseIds: string[]): Promise<RecordContext> {
  const db = supabase();
  const [b, p] = await Promise.all([
    db.rpc("exercise_bests", { p_exercise_ids: exerciseIds, p_session_id: session.id }),
    session.routine_id
      ? db.rpc("previous_session_totals", { p_routine_id: session.routine_id, p_session_id: session.id })
      : Promise.resolve({ data: [], error: null }),
  ]);
  const bests: Record<string, Best> = {};
  if (!b.error) {
    for (const row of (b.data ?? []) as Record<string, unknown>[]) {
      bests[String(row.exercise_id)] = {
        max_weight: numOrNull(row.max_weight),
        max_e1rm: numOrNull(row.max_e1rm),
        finished_sessions: num(row.finished_sessions),
      };
    }
  }
  const row = !p.error ? ((p.data ?? []) as Record<string, unknown>[])[0] : undefined;
  return {
    bests,
    previous: row
      ? { session_id: String(row.session_id), performed_on: String(row.performed_on), sets: num(row.sets), volume: num(row.volume) }
      : null,
  };
}

// ---------------------------------------------------------------- calendario y racha
// Clave NUEVA: gt.calendar.v1 = TrainingSession[] del servidor (copia para verlo sin red).
const CALENDAR_KEY = "gt.calendar.v1";

/** Sesiones que cuentan como entreno, del servidor (con copia offline). Nunca lanza. */
export async function fetchTrainingSessions(): Promise<{ sessions: TrainingSession[]; fromCache: boolean }> {
  try {
    const { data, error } = await supabase().rpc("training_sessions");
    if (error) throw new Error(error.message);
    const sessions = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      session_id: String(r.session_id),
      performed_on: String(r.performed_on),
      finished: Boolean(r.finished),
      sets: num(r.sets),
    }));
    writeCache(CALENDAR_KEY, sessions);
    return { sessions, fromCache: false };
  } catch {
    return { sessions: readCache<TrainingSession[]>(CALENDAR_KEY) ?? [], fromCache: true };
  }
}
