"use client";

/**
 * Cola de escrituras pendientes ("outbox").
 * Toda escritura del entrenamiento pasa por aquí: se aplica al instante en la UI
 * y se envía a Supabase en segundo plano. Los IDs (también el de la sesión) se
 * generan en el cliente.
 *
 * ALMACENAMIENTO (no cambiar sin migración que conserve lo existente):
 * - localStorage "gt.outbox.v1": array de pendientes (OutboxOp), en orden.
 * - localStorage "gt.outbox.failed.v1": array de rechazados ({ op, error, status?, at?, code? }).
 * Los campos nuevos son siempre OPCIONALES para que las colas guardadas por
 * versiones anteriores se sigan leyendo tal cual.
 *
 * Orden de envío: primero las sesiones (upsert de workout_sessions), después las
 * series y demás, y al final "terminar entreno" (update de workout_sessions).
 *
 * Política de errores:
 * - Sin red (fetch fallido, timeout de 20 s, o fallo de red al renovar el token):
 *   sigue pendiente y se reintenta sola.
 * - 401 con la renovación del token rechazada: pasa a rechazados.
 * - 23503 (la sesión de una serie no existe): se crea la sesión que falta (sin pisar
 *   una existente) y se reintenta. Si aun así falla, queda en rechazados y vuelve
 *   sola a pendientes en cuanto esa sesión se suba.
 * - Cualquier otro error: pasa a rechazados con el detalle. Nunca se borran solos.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase/client";
import { buildRecoveredSession } from "./recovery";

type OpBody =
  | { kind: "upsert"; table: string; row: Record<string, unknown>; ignoreDuplicates?: boolean }
  | { kind: "update"; table: string; id: string; values: Record<string, unknown> }
  | { kind: "delete"; table: string; id: string };

export type OutboxOp = OpBody & {
  opId: string;
  /** Intentos fallidos por falta de red. */
  attempts?: number;
  /** Último error (para mostrarlo en Ajustes). */
  lastError?: string;
  /** Sesión reconstruida en el móvil porque faltaba en el servidor. */
  recovered?: boolean;
  /** Momento en que el servidor la rechazó (si volvió de rechazados). */
  failedAt?: number;
};

export interface FailedOp {
  op: OutboxOp;
  error: string;
  status?: number;
  /** Código de Postgres/PostgREST (p. ej. 23503). Ausente en rechazados antiguos. */
  code?: string;
  at?: number;
}

interface State {
  pending: OutboxOp[];
  failed: FailedOp[];
  syncing: boolean;
}

const KEY = "gt.outbox.v1";
const FAILED_KEY = "gt.outbox.failed.v1";
const REQUEST_TIMEOUT_MS = 20_000;
const listeners = new Set<() => void>();
let state: State = { pending: [], failed: [], syncing: false };
let loaded = false;
let flushing: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** Sesiones que ya sabemos que existen en el servidor (evita consultas repetidas). */
const knownSessions = new Set<string>();

/**
 * Lee un array guardado. Si el contenido no se puede interpretar, NO se pierde:
 * se copia tal cual a "<clave>.backup.<fecha>" antes de seguir con un array vacío.
 */
function readArray<T>(key: string): T[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as T[];
    throw new Error("no es un array");
  } catch {
    try {
      if (raw) localStorage.setItem(`${key}.backup.${Date.now()}`, raw);
    } catch {
      /* sin espacio */
    }
    return [];
  }
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = { pending: readArray<OutboxOp>(KEY), failed: readArray<FailedOp>(FAILED_KEY), syncing: false };
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(state.pending));
    localStorage.setItem(FAILED_KEY, JSON.stringify(state.failed));
  } catch {
    /* almacenamiento lleno o bloqueado: seguimos en memoria */
  }
  listeners.forEach((l) => l());
}

export function enqueue(...ops: OpBody[]) {
  load();
  const withIds = ops.map((op) => ({ ...op, opId: crypto.randomUUID() }) as OutboxOp);
  set({ pending: [...state.pending, ...withIds] });
  void flush();
}

export function getPending(): OutboxOp[] {
  load();
  return state.pending;
}

export function getFailed(): FailedOp[] {
  load();
  return state.failed;
}

// ------------------------------------------------------------------ clasificación

export interface SupabaseResult {
  status: number;
  error: { message?: string; code?: string; details?: string; hint?: string } | null;
  data?: unknown;
}

export type Outcome = "ok" | "network" | "auth" | "fatal";

/**
 * - ok: 2xx sin error.
 * - network: la petición no llegó a tener respuesta (status 0: sin red, timeout, abortada).
 * - auth: 401 (token caducado o inválido).
 * - fatal: cualquier otra respuesta de error.
 */
export function classify(res: SupabaseResult): Outcome {
  if (!res.error && res.status >= 200 && res.status < 300) return "ok";
  if (res.status === 0) return "network";
  if (res.status === 401) return "auth";
  return "fatal";
}

/** ¿Falla porque la sesión de la serie no existe (FK compuesta, 23503)? */
export function isMissingSession(res: { error?: { code?: string; message?: string } | null } | FailedOp): boolean {
  const code = "op" in res ? res.code : res.error?.code;
  const text = "op" in res ? res.error : `${res.error?.message ?? ""}`;
  return code === "23503" || /23503|workout_sets_session_id_user_id_fkey/.test(String(text));
}

/** Texto legible con todo lo útil de la respuesta de Supabase. */
export function describeError(res: SupabaseResult): string {
  if (res.status === 0) return `Sin conexión (${res.error?.message ?? "la petición no llegó al servidor"})`;
  const e = res.error ?? {};
  const parts = [`HTTP ${res.status}${e.code ? ` · ${e.code}` : ""}`, e.message];
  if (e.details) parts.push(e.details);
  if (e.hint) parts.push(`Pista: ${e.hint}`);
  return parts.filter(Boolean).join(" — ").slice(0, 500);
}

function timeoutSignal(): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const c = new AbortController();
  setTimeout(() => c.abort(), REQUEST_TIMEOUT_MS);
  return c.signal;
}

async function run(op: OutboxOp): Promise<SupabaseResult> {
  const db = supabase();
  const signal = timeoutSignal();
  try {
    switch (op.kind) {
      case "upsert":
        return await db
          .from(op.table)
          .upsert(op.row, { onConflict: "id", ignoreDuplicates: Boolean(op.ignoreDuplicates) })
          .abortSignal(signal);
      case "update": {
        if (op.table !== "workout_sessions") {
          return await db.from(op.table).update(op.values).eq("id", op.id).abortSignal(signal);
        }
        // "Terminar entreno": si la sesión aún no existe, el UPDATE afecta 0 filas y
        // Postgres responde 204 (éxito). Antes se daba por bueno y el ended_at se perdía.
        // Ahora se trata como dependencia pendiente (23503): queda en rechazados y vuelve
        // sola a la cola cuando la sesión se sube.
        const res = await db.from(op.table).update(op.values).eq("id", op.id).select("id").abortSignal(signal);
        if (!res.error && Array.isArray(res.data) && res.data.length === 0) {
          return {
            status: 409,
            error: { code: "23503", message: `La sesión ${op.id} aún no existe en el servidor; se terminará cuando se suba.` },
          };
        }
        return res;
      }
      case "delete":
        return await db.from(op.table).delete().eq("id", op.id).abortSignal(signal);
    }
  } catch (e) {
    return { status: 0, error: { message: String(e) } };
  }
}

// ------------------------------------------------------------------ dependencias sesión → series

/** Sesión de la que depende una operación (series y "terminar entreno"). */
export function sessionIdOf(op: OutboxOp): string | null {
  if (op.table === "workout_sets" && op.kind === "upsert") return (op.row.session_id as string) ?? null;
  if (op.table === "workout_sessions" && (op.kind === "update" || op.kind === "delete")) return op.id;
  return null;
}

function isSessionUpsert(op: OutboxOp): op is Extract<OutboxOp, { kind: "upsert" }> {
  return op.table === "workout_sessions" && op.kind === "upsert";
}

/**
 * Orden estable de envío: 1) sesiones, 2) series y demás, 3) terminar/borrar sesiones.
 * Dentro de cada grupo se conserva el orden en que se apuntaron.
 */
export function orderForSync(ops: OutboxOp[]): OutboxOp[] {
  const phase = (op: OutboxOp) => (isSessionUpsert(op) ? 0 : op.table === "workout_sessions" ? 2 : 1);
  return ops
    .map((op, i) => ({ op, i }))
    .sort((a, b) => phase(a.op) - phase(b.op) || a.i - b.i)
    .map((x) => x.op);
}

function recoveredSessionOp(sessionId: string): Extract<OutboxOp, { kind: "upsert" }> {
  const ops = [...state.pending, ...state.failed.map((f) => f.op)];
  const failTimes = [
    ...state.failed.filter((f) => sessionIdOf(f.op) === sessionId && f.at).map((f) => f.at!),
    ...state.pending.filter((op) => sessionIdOf(op) === sessionId && op.failedAt).map((op) => op.failedAt!),
  ];
  const row = buildRecoveredSession(sessionId, ops, failTimes);
  return {
    opId: crypto.randomUUID(),
    kind: "upsert",
    table: "workout_sessions",
    row: { ...row },
    // Solo se crea si NO existe: nunca pisa una sesión que ya esté en el servidor.
    ignoreDuplicates: true,
    recovered: true,
  };
}

/**
 * Antes de enviar series: para cada sesión de la que dependen y que NO se va a
 * crear desde la cola, comprueba si existe en el servidor y, si no, encola su
 * creación delante. Devuelve "network" si no se pudo comprobar por falta de red.
 */
async function ensureSessionsExist(): Promise<"ok" | "network"> {
  const queued = new Set(state.pending.filter(isSessionUpsert).map((op) => op.row.id as string));
  const needed = [
    ...new Set(state.pending.map(sessionIdOf).filter((id): id is string => !!id && !queued.has(id) && !knownSessions.has(id))),
  ];
  if (needed.length === 0) return "ok";

  let res: SupabaseResult;
  try {
    res = await supabase().from("workout_sessions").select("id").in("id", needed).abortSignal(timeoutSignal());
  } catch (e) {
    res = { status: 0, error: { message: String(e) } };
  }
  const outcome = classify(res);
  if (outcome === "network") return "network";
  if (outcome !== "ok") return "ok"; // no se pudo comprobar: se resolverá al enviar (23503)

  const existing = new Set(((res.data as { id: string }[]) ?? []).map((r) => r.id));
  existing.forEach((id) => knownSessions.add(id));
  const missing = needed.filter((id) => !existing.has(id));
  if (missing.length > 0) {
    set({ pending: orderForSync([...missing.map(recoveredSessionOp), ...state.pending]) });
  }
  return "ok";
}

/** Cuando una sesión ya existe, sus rechazados por 23503 vuelven solos a pendientes. */
function requeueDependents(sessionId: string) {
  const back = state.failed.filter((f) => sessionIdOf(f.op) === sessionId && isMissingSession(f));
  if (back.length === 0) return;
  const ids = new Set(back.map((f) => f.op.opId));
  set({
    failed: state.failed.filter((f) => !ids.has(f.op.opId)),
    pending: orderForSync([
      ...state.pending,
      ...back.map((f) => ({ ...f.op, attempts: 0, lastError: undefined, failedAt: f.op.failedAt ?? f.at })),
    ]),
  });
}

// ------------------------------------------------------------------ sincronización

function retryDelay(attempts: number) {
  return Math.min(15_000 * 2 ** Math.max(0, attempts - 1), 5 * 60_000);
}

function replaceOp(op: OutboxOp) {
  set({ pending: state.pending.map((p) => (p.opId === op.opId ? op : p)) });
}

function removeOp(op: OutboxOp) {
  set({ pending: state.pending.filter((p) => p.opId !== op.opId) });
}

/** Mueve a rechazados. NO hay tope: los rechazados nunca se borran solos. */
function moveToFailed(op: OutboxOp, res: SupabaseResult, error = describeError(res)) {
  console.error("Outbox: operación rechazada por el servidor", { op, response: res });
  set({
    pending: state.pending.filter((p) => p.opId !== op.opId),
    failed: [
      ...state.failed,
      { op: { ...op, lastError: error }, error, status: res.status, code: res.error?.code, at: Date.now() },
    ],
  });
}

/** ¿El fallo al renovar el token es por falta de red (y no porque la sesión no valga)? */
function isNetworkAuthError(error: { name?: string; status?: number } | null): boolean {
  if (!error) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return error.name === "AuthRetryableFetchError" || error.status === 0;
}

function onNetworkFailure(op: OutboxOp, res: SupabaseResult) {
  const attempts = (op.attempts ?? 0) + 1;
  replaceOp({ ...op, attempts, lastError: describeError(res) });
  scheduleRetry(retryDelay(attempts));
}

export function flush(): Promise<void> {
  load();
  if (flushing) return flushing;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  flushing = (async () => {
    set({ syncing: true });
    try {
      // 1) Orden: sesiones → series → terminar entreno.
      set({ pending: orderForSync(state.pending) });
      // 2) Recuperación: crear las sesiones que falten antes de enviar sus series.
      if ((await ensureSessionsExist()) === "network") {
        if (state.pending[0]) onNetworkFailure(state.pending[0], { status: 0, error: { message: "sin red" } });
        return;
      }

      while (state.pending.length > 0) {
        const op = state.pending[0];
        let res = await run(op);
        let outcome = classify(res);

        if (outcome === "auth") {
          const { error } = await supabase().auth.refreshSession();
          if (isNetworkAuthError(error)) {
            onNetworkFailure(op, { status: 0, error: { message: `no se pudo renovar la sesión (${error!.message})` } });
            break;
          }
          if (!error) {
            res = await run(op);
            outcome = classify(res);
          }
          if (outcome === "auth") {
            moveToFailed(op, res, `Sesión caducada: vuelve a iniciar sesión y pulsa "Reintentar rechazados". (${describeError(res)})`);
            continue;
          }
        }

        // La sesión de esta serie no existe: crearla (sin pisar) y reintentar una vez.
        const sid = sessionIdOf(op);
        if (outcome === "fatal" && op.table === "workout_sets" && sid && isMissingSession(res)) {
          const create = recoveredSessionOp(sid);
          let created = await run(create);
          if (classify(created) === "fatal" && isMissingSession(created)) {
            // La rutina deducida ya no existe: crear la sesión sin rutina.
            created = await run({ ...create, row: { ...create.row, routine_id: null } });
          }
          if (classify(created) === "network") {
            onNetworkFailure(op, created);
            break;
          }
          if (classify(created) === "ok") {
            knownSessions.add(sid);
            requeueDependents(sid);
            res = await run(op);
            outcome = classify(res);
          }
        }

        if (outcome === "ok") {
          removeOp(op);
          if (isSessionUpsert(op)) {
            knownSessions.add(op.row.id as string);
            requeueDependents(op.row.id as string);
          }
          continue;
        }
        if (outcome === "network") {
          onNetworkFailure(op, res);
          break; // sin red: el resto de la cola también fallaría
        }
        moveToFailed(op, res);
      }
    } finally {
      set({ syncing: false });
      flushing = null;
    }
  })();
  return flushing;
}

function scheduleRetry(ms: number) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flush();
  }, ms);
}

// ------------------------------------------------------------------ acciones de Ajustes (manuales)

/** Vacía la cola de pendientes (no se suben). Solo desde el botón, con confirmación. */
export function discardPending(): number {
  load();
  const n = state.pending.length;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  set({ pending: [] });
  return n;
}

/** Olvida los rechazados. Solo desde el botón, con confirmación. */
export function discardFailed(): number {
  load();
  const n = state.failed.length;
  set({ failed: [] });
  return n;
}

/** @deprecated usa discardFailed */
export const clearFailed = discardFailed;

/** "Reintentar rechazados": vuelven a pendientes (en orden de envío) y se sincroniza. */
export function retryFailed() {
  load();
  const ops = state.failed.map((f) => ({ ...f.op, attempts: 0, lastError: undefined, failedAt: f.op.failedAt ?? f.at }));
  set({ failed: [], pending: orderForSync([...ops, ...state.pending]) });
  return flush();
}

// ------------------------------------------------------------------ React

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  return () => listeners.delete(l);
}

const serverSnapshot: State = { pending: [], failed: [], syncing: false };

export function useOutbox(): State {
  return useSyncExternalStore(
    subscribe,
    () => {
      load();
      return state;
    },
    () => serverSnapshot,
  );
}

/**
 * Aplica las operaciones pendientes de una tabla sobre filas leídas del servidor,
 * para que la UI muestre lo que todavía no se ha sincronizado.
 */
export function overlay<T extends { id: string }>(
  table: string,
  rows: T[],
  filter: (row: Record<string, unknown>) => boolean,
): T[] {
  const map = new Map(rows.map((r) => [r.id, r]));
  for (const op of getPending()) {
    if (op.table !== table) continue;
    if (op.kind === "upsert" && filter(op.row)) {
      map.set(op.row.id as string, { ...(map.get(op.row.id as string) ?? {}), ...op.row } as T);
    } else if (op.kind === "update" && map.has(op.id)) {
      map.set(op.id, { ...map.get(op.id)!, ...op.values } as T);
    } else if (op.kind === "delete") {
      map.delete(op.id);
    }
  }
  return [...map.values()];
}

/** Descripción corta de una operación para la lista de Ajustes. */
export function describeOp(op: OutboxOp): string {
  const what = op.table === "workout_sets" ? "Serie" : op.table === "workout_sessions" ? "Entreno" : op.table;
  if (op.kind === "delete") return `${what}: borrar`;
  if (op.kind === "update") {
    if (op.table === "workout_sessions" && "ended_at" in op.values) return `${what}: terminar`;
    return `${what}: editar`;
  }
  const r = op.row;
  if (op.table === "workout_sets") {
    const w = String(r.weight ?? "?").replace(".", ",");
    return `${what}: ${w} kg × ${r.reps ?? "?"}${r.set_type === "dropset" ? " (dropset)" : ""}`;
  }
  if (op.table === "workout_sessions") {
    const label = `${r.routine_name ?? ""} ${r.performed_on ?? ""}`.trim();
    return op.recovered ? `${what} recuperado: ${label}` : `${what}: ${label}`;
  }
  return `${what}: guardar`;
}
