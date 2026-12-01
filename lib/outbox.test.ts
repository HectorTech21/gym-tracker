import { beforeEach, describe, expect, it, vi } from "vitest";

// --- Entorno de navegador mínimo (localStorage, window, document) ---
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
  },
  window: { addEventListener: () => {} },
  document: { addEventListener: () => {}, visibilityState: "visible" },
});

// --- Supabase simulado: cada llamada responde con lo que diga `responder` ---
type Res = { error: { message: string; code?: string; hint?: string } | null; status: number };
let responder: (table: string, kind: string) => Res = () => ({ error: null, status: 201 });
let refreshError: { message: string } | null = null;
const calls: { table: string; kind: string; arg: unknown }[] = [];

const NETWORK: Res = { error: { message: "TypeError: Failed to fetch" }, status: 0 };

vi.mock("./supabase/client", () => ({
  supabase: () => ({
    auth: { refreshSession: () => Promise.resolve({ error: refreshError }) },
    from: (table: string) => {
      const done = (kind: string, arg: unknown) => {
        calls.push({ table, kind, arg });
        const result = responder(table, kind);
        return { abortSignal: () => Promise.resolve(result) };
      };
      return {
        upsert: (row: unknown) => done("upsert", row),
        update: (values: unknown) => ({ eq: () => ({ ...done("update", values), select: () => done("update", values) }) }),
        delete: () => ({ eq: (_c: string, id: string) => done("delete", id) }),
        select: () => ({ in: (_c: string, ids: unknown) => done("select", ids) }),
      };
    },
  }),
}));

async function freshOutbox() {
  vi.resetModules();
  return import("./outbox");
}

beforeEach(() => {
  store.clear();
  calls.length = 0;
  responder = () => ({ error: null, status: 201 });
  refreshError = null;
  vi.useFakeTimers();
});

describe("classify", () => {
  it("solo los fallos sin respuesta cuentan como red", async () => {
    const { classify } = await freshOutbox();
    expect(classify({ status: 201, error: null })).toBe("ok");
    expect(classify({ status: 204, error: null })).toBe("ok");
    expect(classify(NETWORK)).toBe("network");
    expect(classify({ status: 0, error: { message: "TimeoutError: signal timed out" } })).toBe("network");
    expect(classify({ status: 401, error: { message: "JWT expired" } })).toBe("auth");
    for (const status of [400, 403, 404, 409, 422, 429, 500, 503]) {
      expect(classify({ status, error: { message: "x" } })).toBe("fatal");
    }
  });

  it("describeError incluye código, mensaje y pista", async () => {
    const { describeError } = await freshOutbox();
    expect(
      describeError({ status: 400, error: { message: "Could not find the 'scheme' column", code: "PGRST204", hint: "¿rep_ranges?" } }),
    ).toBe("HTTP 400 · PGRST204 — Could not find the 'scheme' column — Pista: ¿rep_ranges?");
  });
});

describe("outbox", () => {
  it("envía en orden FIFO y vacía la cola", async () => {
    const ob = await freshOutbox();
    ob.enqueue(
      { kind: "upsert", table: "workout_sessions", row: { id: "s1" } },
      { kind: "upsert", table: "workout_sets", row: { id: "a", session_id: "s1" } },
    );
    await ob.flush();
    expect(calls.map((c) => c.table)).toEqual(["workout_sessions", "workout_sets"]);
    expect(ob.getPending()).toHaveLength(0);
  });

  it("sin red: sigue pendiente, guarda el error y se reintenta sola", async () => {
    const ob = await freshOutbox();
    responder = () => NETWORK;
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a", session_id: "s1" } });
    await ob.flush();
    expect(ob.getPending()).toHaveLength(1);
    expect(ob.getPending()[0].attempts).toBe(1);
    expect(ob.getPending()[0].lastError).toContain("Sin conexión");
    expect(JSON.parse(store.get("gt.outbox.v1")!)).toHaveLength(1);

    responder = () => ({ error: null, status: 201 });
    await vi.advanceTimersByTimeAsync(15_000);
    await ob.flush();
    expect(ob.getPending()).toHaveLength(0);
  });

  it("la cola sobrevive a cerrar la app", async () => {
    let ob = await freshOutbox();
    responder = () => NETWORK;
    ob.enqueue({ kind: "delete", table: "workout_sets", id: "x" });
    await ob.flush();
    ob = await freshOutbox(); // nueva carga de la app
    expect(ob.getPending()).toHaveLength(1);
  });

  it("un error de datos pasa a fallidos y NO bloquea lo siguiente", async () => {
    const ob = await freshOutbox();
    responder = (table) =>
      table === "bad"
        ? { error: { message: 'violates check constraint "x"', code: "23514" }, status: 400 }
        : { error: null, status: 201 };
    ob.enqueue(
      { kind: "upsert", table: "bad", row: { id: "1" } },
      { kind: "upsert", table: "workout_sets", row: { id: "2" } },
    );
    await ob.flush();
    expect(ob.getPending()).toHaveLength(0);
    expect(calls.map((c) => c.table)).toEqual(["bad", "workout_sets"]);
    const failed = JSON.parse(store.get("gt.outbox.failed.v1")!);
    expect(failed).toHaveLength(1);
    expect(failed[0].error).toContain("23514");
    expect(failed[0].status).toBe(400);
  });

  it("errores del servidor (5xx, 429…) tampoco atascan la cola", async () => {
    const ob = await freshOutbox();
    responder = () => ({ error: { message: "Internal error" }, status: 500 });
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a" } });
    await ob.flush();
    expect(ob.getPending()).toHaveLength(0);
    expect(ob.useOutbox).toBeDefined();
    expect(JSON.parse(store.get("gt.outbox.failed.v1")!)).toHaveLength(1);
    // y no queda ningún reintento automático programado
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(0);
  });

  it("401: renueva la sesión y reintenta una vez", async () => {
    const ob = await freshOutbox();
    let n = 0;
    responder = () => (n++ === 0 ? { error: { message: "JWT expired", code: "PGRST303" }, status: 401 } : { error: null, status: 201 });
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a" } });
    await ob.flush();
    expect(calls).toHaveLength(2);
    expect(ob.getPending()).toHaveLength(0);
    expect(store.get("gt.outbox.failed.v1")).toBe("[]");
  });

  it("401 persistente: pasa a fallidos con aviso de volver a iniciar sesión", async () => {
    const ob = await freshOutbox();
    refreshError = { message: "Invalid Refresh Token" };
    responder = () => ({ error: { message: "JWT expired" }, status: 401 });
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a" } });
    await ob.flush();
    const failed = JSON.parse(store.get("gt.outbox.failed.v1")!);
    expect(failed[0].error).toContain("vuelve a iniciar sesión");
  });

  it("descartar pendientes vacía la cola y cancela el reintento", async () => {
    const ob = await freshOutbox();
    responder = () => NETWORK;
    ob.enqueue(
      { kind: "upsert", table: "workout_sessions", row: { id: "s1" } },
      { kind: "upsert", table: "workout_sets", row: { id: "a" } },
      { kind: "upsert", table: "workout_sets", row: { id: "b" } },
      { kind: "update", table: "workout_sessions", id: "s1", values: { ended_at: "x" } },
    );
    await ob.flush();
    expect(ob.getPending()).toHaveLength(4);
    expect(ob.discardPending()).toBe(4);
    expect(ob.getPending()).toHaveLength(0);
    expect(JSON.parse(store.get("gt.outbox.v1")!)).toEqual([]);
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(0);
  });

  it("reintentar fallidos los vuelve a enviar; descartar fallidos los olvida", async () => {
    const ob = await freshOutbox();
    responder = () => ({ error: { message: "bad" }, status: 400 });
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a" } });
    await ob.flush();
    expect(JSON.parse(store.get("gt.outbox.failed.v1")!)).toHaveLength(1);

    responder = () => ({ error: null, status: 201 });
    await ob.retryFailed();
    expect(JSON.parse(store.get("gt.outbox.failed.v1")!)).toHaveLength(0);
    expect(ob.getPending()).toHaveLength(0);

    responder = () => ({ error: { message: "bad" }, status: 400 });
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "b" } });
    await ob.flush();
    expect(ob.discardFailed()).toBe(1);
    expect(JSON.parse(store.get("gt.outbox.failed.v1")!)).toHaveLength(0);
  });

  it("describeOp resume la operación", async () => {
    const { describeOp } = await freshOutbox();
    expect(describeOp({ opId: "1", kind: "upsert", table: "workout_sets", row: { weight: 62.5, reps: 8 } })).toBe(
      "Serie: 62,5 kg × 8",
    );
    expect(describeOp({ opId: "2", kind: "update", table: "workout_sessions", id: "s", values: { ended_at: "x" } })).toBe(
      "Entreno: terminar",
    );
  });

  it("overlay muestra lo pendiente sobre lo del servidor", async () => {
    const ob = await freshOutbox();
    responder = () => NETWORK;
    ob.enqueue(
      { kind: "upsert", table: "workout_sets", row: { id: "new", session_id: "s1", reps: 8 } },
      { kind: "update", table: "workout_sets", id: "old", values: { reps: 10 } },
      { kind: "delete", table: "workout_sets", id: "gone" },
      { kind: "upsert", table: "workout_sets", row: { id: "other", session_id: "s2" } },
    );
    await ob.flush();
    const server = [
      { id: "old", session_id: "s1", reps: 6 },
      { id: "gone", session_id: "s1", reps: 5 },
    ];
    expect(ob.overlay("workout_sets", server, (r) => r.session_id === "s1")).toEqual([
      { id: "old", session_id: "s1", reps: 10 },
      { id: "new", session_id: "s1", reps: 8 },
    ]);
  });
});
