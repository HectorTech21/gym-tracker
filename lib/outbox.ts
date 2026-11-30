"use client";

/**
 * Cola de escrituras pendientes ("outbox").
 * Toda escritura del entrenamiento pasa por aquí: se aplica al instante en la UI
 * y se envía a Supabase en segundo plano. Los IDs se generan en el cliente, así que
 * el orden FIFO garantiza que la sesión se crea antes que sus series.
 *
 * Política de errores:
 * - Sin red (fetch fallido o petición de más de 20 s): la operación sigue pendiente
 *   y se reintenta sola (al volver la red, al abrir la app y con espera creciente).
 * - 401 (sesión caducada): se renueva la sesión y se reintenta una vez; si sigue
 *   fallando, pasa a fallidos.
 * - Cualquier otro error (datos inválidos, permisos, servidor…): pasa a FALLIDOS con
 *   el detalle, para no bloquear la cola. Desde Ajustes se puede reintentar o descartar.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase/client";

type OpBody =
  | { kind: "upsert"; table: string; row: Record<string, unknown> }
  | { kind: "update"; table: string; id: string; values: Record<string, unknown> }
  | { kind: "delete"; table: string; id: string };

export type OutboxOp = OpBody & {
  opId: string;
  /** Intentos fallidos por falta de red. */
  attempts?: number;
  /** Último error (para mostrarlo en Ajustes). */
  lastError?: string;
};

export interface FailedOp {
  op: OutboxOp;
  error: string;
  status?: number;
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

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = {
      pending: JSON.parse(localStorage.getItem(KEY) ?? "[]"),
      failed: JSON.parse(localStorage.getItem(FAILED_KEY) ?? "[]"),
      syncing: false,
    };
  } catch {
    state = { pending: [], failed: [], syncing: false };
  }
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

// ------------------------------------------------------------------ clasificación

export interface SupabaseResult {
  status: number;
  error: { message?: string; code?: string; details?: string; hint?: string } | null;
}

export type Outcome = "ok" | "network" | "auth" | "fatal";

/**
 * - ok: 2xx sin error.
 * - network: la petición no llegó a tener respuesta (status 0: sin red, timeout, abortada).
 * - auth: 401 (token caducado o inválido).
 * - fatal: cualquier otra respuesta de error. Reintentar sin cambiar nada no la arregla.
 */
export function classify(res: SupabaseResult): Outcome {
  if (!res.error && res.status >= 200 && res.status < 300) return "ok";
  if (res.status === 0) return "network";
  if (res.status === 401) return "auth";
  return "fatal";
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
        return await db.from(op.table).upsert(op.row, { onConflict: "id" }).abortSignal(signal);
      case "update":
        return await db.from(op.table).update(op.values).eq("id", op.id).abortSignal(signal);
      case "delete":
        return await db.from(op.table).delete().eq("id", op.id).abortSignal(signal);
    }
  } catch (e) {
    return { status: 0, error: { message: String(e) } };
  }
}

function retryDelay(attempts: number) {
  return Math.min(15_000 * 2 ** Math.max(0, attempts - 1), 5 * 60_000);
}

function replaceHead(op: OutboxOp) {
  set({ pending: state.pending.map((p) => (p.opId === op.opId ? op : p)) });
}

function moveToFailed(op: OutboxOp, res: SupabaseResult, error = describeError(res)) {
  console.error("Outbox: operación rechazada por el servidor", { op, response: res });
  set({
    pending: state.pending.filter((p) => p.opId !== op.opId),
    failed: [...state.failed, { op: { ...op, lastError: error }, error, status: res.status, at: Date.now() }].slice(-50),
  });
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
      while (state.pending.length > 0) {
        const op = state.pending[0];
        let res = await run(op);
        let outcome = classify(res);

        if (outcome === "auth") {
          // Renovar la sesión y probar una vez más.
          const { error } = await supabase().auth.refreshSession();
          if (!error) {
            res = await run(op);
            outcome = classify(res);
          }
          if (outcome === "auth") {
            moveToFailed(op, res, `Sesión caducada: vuelve a iniciar sesión y pulsa "Reintentar". (${describeError(res)})`);
            continue;
          }
        }

        if (outcome === "ok") {
          set({ pending: state.pending.filter((p) => p.opId !== op.opId) });
          continue;
        }
        if (outcome === "network") {
          const attempts = (op.attempts ?? 0) + 1;
          replaceHead({ ...op, attempts, lastError: describeError(res) });
          scheduleRetry(retryDelay(attempts));
          break; // sin red: el resto de la cola también fallaría
        }
        // fatal: apartar para no bloquear lo demás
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

// ------------------------------------------------------------------ acciones de Ajustes

/** Vacía la cola de pendientes (no se suben). Devuelve cuántos se descartaron. */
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

/** Olvida los fallidos. */
export function discardFailed(): number {
  load();
  const n = state.failed.length;
  set({ failed: [] });
  return n;
}

/** @deprecated usa discardFailed */
export const clearFailed = discardFailed;

/** Vuelve a poner los fallidos en la cola (delante, en su orden) e intenta subirlos. */
export function retryFailed() {
  load();
  const ops = state.failed.map((f) => ({ ...f.op, attempts: 0, lastError: undefined }));
  set({ failed: [], pending: [...ops, ...state.pending] });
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
  const what =
    op.table === "workout_sets" ? "Serie" : op.table === "workout_sessions" ? "Entreno" : op.table;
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
  if (op.table === "workout_sessions") return `${what}: ${r.routine_name ?? ""} ${r.performed_on ?? ""}`.trim();
  return `${what}: guardar`;
}
