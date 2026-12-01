/**
 * Recuperación de series cuya sesión no existe en el servidor (23503) y
 * compatibilidad con colas guardadas por la versión anterior.
 * Simula un servidor con la misma FK compuesta que Postgres:
 * workout_sets(session_id, user_id) → workout_sessions(id, user_id).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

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

// ---------------------------------------------------------------- servidor simulado
type Row = Record<string, unknown>;
const server = {
  sessions: new Map<string, Row>(),
  sets: new Map<string, Row>(),
  routines: new Set<string>(),
  log: [] as string[],
  offline: false,
  /** Nº de próximas peticiones que responderán 401 (token caducado). */
  unauthorized: 0,
  /** Sesiones que la consulta dice que existen aunque no estén (carrera entre comprobar y actualizar). */
  ghosts: new Set<string>(),
};
let refreshError: { message: string; name?: string; status?: number } | null = null;

const FK_ERROR = {
  status: 409,
  error: {
    code: "23503",
    message: 'insert or update on table "workout_sets" violates foreign key constraint "workout_sets_session_id_user_id_fkey"',
    details: 'Key (session_id, user_id) is not present in table "workout_sessions".',
  },
};
const NET = { status: 0, error: { message: "TypeError: Failed to fetch" } };

function respond(fn: () => { status: number; error: unknown; data?: unknown }) {
  return {
    abortSignal: () => {
      if (server.offline) return Promise.resolve(NET);
      if (server.unauthorized > 0) {
        server.unauthorized--;
        return Promise.resolve({ status: 401, error: { code: "PGRST303", message: "JWT expired" } });
      }
      return Promise.resolve(fn());
    },
  };
}

vi.mock("./supabase/client", () => ({
  supabase: () => ({
    auth: { refreshSession: () => Promise.resolve({ error: refreshError }) },
    from: (table: string) => ({
      upsert: (row: Row, opts: { ignoreDuplicates?: boolean }) =>
        respond(() => {
          server.log.push(`upsert ${table} ${row.id}${opts?.ignoreDuplicates ? " (si no existe)" : ""}`);
          if (table === "workout_sessions") {
            if (row.routine_id && !server.routines.has(String(row.routine_id))) return FK_ERROR;
            if (opts?.ignoreDuplicates && server.sessions.has(String(row.id))) return { status: 201, error: null };
            server.sessions.set(String(row.id), { ...server.sessions.get(String(row.id)), ...row });
            return { status: 201, error: null };
          }
          if (table === "workout_sets") {
            if (!server.sessions.has(String(row.session_id))) return FK_ERROR;
            server.sets.set(String(row.id), row);
            return { status: 201, error: null };
          }
          return { status: 201, error: null };
        }),
      update: (values: Row) => ({
        eq: (_c: string, id: string) => {
          const exec = () => {
            server.log.push(`update ${table} ${id}`);
            const s = server.sessions.get(id);
            if (s) Object.assign(s, values); // como Postgres: 0 filas si no existe, sin error
            return { status: 200, error: null, data: s ? [{ id }] : [] };
          };
          return { ...respond(exec), select: () => respond(exec) };
        },
      }),
      delete: () => ({ eq: () => respond(() => ({ status: 204, error: null })) }),
      select: () => ({
        in: (_c: string, ids: string[]) =>
          respond(() => {
            server.log.push(`select ${table} ${ids.length}`);
            return { status: 200, error: null, data: ids.filter((id) => server.sessions.has(id) || server.ghosts.has(id)).map((id) => ({ id })) };
          }),
      }),
    }),
  }),
}));

async function fresh() {
  vi.resetModules();
  return import("./outbox");
}

beforeEach(() => {
  store.clear();
  server.sessions.clear();
  server.sets.clear();
  server.routines = new Set(["rA"]);
  server.log = [];
  server.offline = false;
  server.unauthorized = 0;
  server.ghosts = new Set();
  refreshError = null;
  vi.useFakeTimers();
});

// ---------------------------------------------------------------- datos como en el iPhone
const SESSION = "5f0c2b1e-9a1d-4c1e-8f3a-0a1b2c3d4e5f";
const ENDED = "2026-11-30T19:40:00.000Z";

/** Cola de rechazados EXACTAMENTE como la escribe la versión desplegada (b40522f…eadcdb3). */
function iphoneRejectedQueue() {
  const fk = 'HTTP 409 · 23503 — insert or update on table "workout_sets" violates foreign key constraint "workout_sets_session_id_user_id_fkey"';
  const sets = Array.from({ length: 18 }, (_, i) => ({
    op: {
      kind: "upsert",
      table: "workout_sets",
      row: {
        id: `set-${i}`,
        session_id: SESSION,
        exercise_id: i < 9 ? "e-press" : "e-jalon",
        set_index: i % 3,
        set_type: "effective",
        weight: 60 + i,
        reps: 10,
        rir: null,
        is_per_side: true,
      },
      opId: `op-${i}`,
      lastError: fk,
    },
    error: fk,
    status: 409,
    at: Date.parse("2026-11-30T19:41:00.000Z") + i * 1000,
  }));
  const finish = {
    op: { kind: "update", table: "workout_sessions", id: SESSION, values: { ended_at: ENDED }, opId: "op-fin", lastError: fk },
    error: fk,
    status: 409,
    at: Date.parse("2026-11-30T19:42:00.000Z"),
  };
  return [...sets, finish];
}

function seedIphone() {
  store.set("gt.outbox.v1", "[]");
  store.set("gt.outbox.failed.v1", JSON.stringify(iphoneRejectedQueue()));
  // Copias offline que ya guarda la app: rutina con esos ejercicios y nombres.
  store.set(
    "gt.routine.rA",
    JSON.stringify({ items: [{ exercise_id: "e-press" }, { exercise_id: "e-jalon" }], last: [], settings: {} }),
  );
  store.set("gt.routine.rB", JSON.stringify({ items: [{ exercise_id: "e-curl" }], last: [], settings: {} }));
  store.set("gt.routines", JSON.stringify([{ id: "rA", name: "Día A" }, { id: "rB", name: "Día B" }]));
}

describe("compatibilidad con la cola guardada en el iPhone", () => {
  it("la nueva versión lee la cola intacta y NO la modifica al cargar", async () => {
    seedIphone();
    const before = store.get("gt.outbox.failed.v1");
    const ob = await fresh();
    expect(ob.getFailed()).toHaveLength(19);
    expect(ob.getPending()).toHaveLength(0);
    expect(store.get("gt.outbox.failed.v1")).toBe(before);
    expect(ob.getFailed().every((f) => ob.isMissingSession(f))).toBe(true); // sin campo code: se detecta por el texto
  });

  it("Reintentar rechazados recupera las 18 series: crea la sesión, sube las series y luego termina", async () => {
    seedIphone();
    const ob = await fresh();
    await ob.retryFailed();

    expect(ob.getPending()).toHaveLength(0);
    expect(ob.getFailed()).toHaveLength(0);
    expect(server.sets.size).toBe(18);

    const session = server.sessions.get(SESSION)!;
    expect(session).toMatchObject({
      id: SESSION,
      routine_id: "rA",
      routine_name: "Día A",
      started_at: ENDED, // la hora más temprana conocida (no hay hora por serie en la cola antigua)
      performed_on: "2026-11-30",
      ended_at: ENDED,
    });
    expect(session).not.toHaveProperty("user_id"); // lo pone Postgres: auth.uid()

    // Orden: comprobar → crear sesión (sin pisar) → 18 series → terminar.
    expect(server.log[0]).toBe("select workout_sessions 1");
    expect(server.log[1]).toBe(`upsert workout_sessions ${SESSION} (si no existe)`);
    expect(server.log.slice(2, 20).every((l) => l.startsWith("upsert workout_sets"))).toBe(true);
    expect(server.log[20]).toBe(`update workout_sessions ${SESSION}`);
  });

  it("sin red durante la recuperación no se pierde nada: todo sigue pendiente", async () => {
    seedIphone();
    server.offline = true;
    const ob = await fresh();
    await ob.retryFailed();
    expect(ob.getPending()).toHaveLength(19);
    expect(ob.getFailed()).toHaveLength(0);
    expect(JSON.parse(store.get("gt.outbox.v1")!)).toHaveLength(19);

    server.offline = false;
    await vi.advanceTimersByTimeAsync(15_000);
    await ob.flush();
    expect(server.sets.size).toBe(18);
    expect(ob.getPending()).toHaveLength(0);
  });

  it("si la rutina deducida ya no existe, crea la sesión sin rutina", async () => {
    seedIphone();
    server.routines = new Set(); // la rutina se borró
    const ob = await fresh();
    await ob.retryFailed();
    expect(server.sets.size).toBe(18);
    expect(server.sessions.get(SESSION)).toMatchObject({ routine_id: null, routine_name: "Día A" });
  });
});

describe("prevención", () => {
  it("series pendientes sin su sesión en la cola: se crea la sesión antes de enviarlas", async () => {
    const ob = await fresh();
    server.offline = true;
    ob.enqueue(
      { kind: "upsert", table: "workout_sets", row: { id: "a", session_id: "s1", exercise_id: "x", created_at: "2026-12-01T08:00:00.000Z" } },
      { kind: "upsert", table: "workout_sets", row: { id: "b", session_id: "s1", exercise_id: "x", created_at: "2026-12-01T08:03:00.000Z" } },
    );
    await ob.flush();
    server.offline = false;
    await ob.flush();
    expect(server.sets.size).toBe(2);
    expect(server.sessions.get("s1")).toMatchObject({ started_at: "2026-12-01T08:00:00.000Z" }); // hora de la 1.ª serie
  });

  it("si la sesión ya existe en el servidor, NO se reescribe", async () => {
    server.sessions.set("s1", { id: "s1", routine_name: "Día B", started_at: "2026-12-01T07:00:00.000Z" });
    const ob = await fresh();
    ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: "a", session_id: "s1" } });
    await ob.flush();
    expect(server.sessions.get("s1")).toEqual({ id: "s1", routine_name: "Día B", started_at: "2026-12-01T07:00:00.000Z" });
    expect(server.log.some((l) => l.startsWith("upsert workout_sessions"))).toBe(false);
  });

  it("orden de envío: sesiones → series → terminar, aunque se apuntaran desordenadas", async () => {
    const { orderForSync } = await fresh();
    const ops = [
      { opId: "1", kind: "upsert", table: "workout_sets", row: { id: "a", session_id: "s" } },
      { opId: "2", kind: "update", table: "workout_sessions", id: "s", values: { ended_at: "x" } },
      { opId: "3", kind: "upsert", table: "workout_sessions", row: { id: "s" } },
      { opId: "4", kind: "delete", table: "workout_sets", id: "a" },
    ] as const;
    expect(orderForSync(ops as never).map((o: { opId: string }) => o.opId)).toEqual(["3", "1", "4", "2"]);
  });

  it("un rechazado por 23503 vuelve solo a pendientes cuando su sesión se sube", async () => {
    const ob = await fresh();
    // Rechazado previo (formato antiguo, sin code) de una serie de la sesión s9.
    store.set(
      "gt.outbox.failed.v1",
      JSON.stringify([{ op: { opId: "f1", kind: "upsert", table: "workout_sets", row: { id: "z", session_id: "s9" } }, error: "HTTP 409 · 23503 — …" }]),
    );
    const ob2 = await fresh();
    void ob;
    ob2.enqueue({ kind: "upsert", table: "workout_sessions", row: { id: "s9", performed_on: "2026-12-01", started_at: "2026-12-01T08:00:00Z" } });
    await ob2.flush();
    expect(ob2.getFailed()).toHaveLength(0);
    expect(server.sets.has("z")).toBe(true);
  });

  it("token caducado y sin red para renovarlo: sigue PENDIENTE (antes se rechazaba y se perdía la sesión)", async () => {
    const ob = await fresh();
    server.unauthorized = 1;
    refreshError = { message: "Failed to fetch", name: "AuthRetryableFetchError", status: 0 };
    ob.enqueue({ kind: "upsert", table: "workout_sessions", row: { id: "s2", performed_on: "2026-12-01" } });
    await ob.flush();
    expect(ob.getFailed()).toHaveLength(0);
    expect(ob.getPending()).toHaveLength(1);
    expect(ob.getPending()[0].lastError).toContain("no se pudo renovar la sesión");

    refreshError = null;
    await vi.advanceTimersByTimeAsync(15_000);
    await ob.flush();
    expect(server.sessions.has("s2")).toBe(true);
  });

  it("token caducado que se renueva bien: se reintenta y sube", async () => {
    const ob = await fresh();
    server.unauthorized = 1;
    ob.enqueue({ kind: "upsert", table: "workout_sessions", row: { id: "s3", performed_on: "2026-12-01" } });
    await ob.flush();
    expect(server.sessions.has("s3")).toBe(true);
    expect(ob.getFailed()).toHaveLength(0);
  });
});

describe("terminar entreno sin que exista la sesión", () => {
  it("si la sesión falta, se recupera primero y el ended_at no se pierde", async () => {
    const ob = await fresh();
    ob.enqueue({ kind: "update", table: "workout_sessions", id: "s5", values: { ended_at: "2026-12-01T19:00:00.000Z" } });
    await ob.flush();
    expect(ob.getPending()).toHaveLength(0);
    expect(ob.getFailed()).toHaveLength(0);
    expect(server.sessions.get("s5")).toMatchObject({ ended_at: "2026-12-01T19:00:00.000Z" });
  });

  it("un UPDATE que afecta 0 filas ya no se da por bueno: queda rechazado y vuelve cuando la sesión se sube", async () => {
    server.ghosts.add("s6"); // la comprobación dice que existe, pero no está
    const ob = await fresh();
    ob.enqueue({ kind: "update", table: "workout_sessions", id: "s6", values: { ended_at: "2026-12-01T19:00:00.000Z" } });
    await ob.flush();
    expect(ob.getPending()).toHaveLength(0);
    expect(ob.getFailed()).toHaveLength(1);
    expect(ob.getFailed()[0].error).toContain("aún no existe");
    expect(ob.isMissingSession(ob.getFailed()[0])).toBe(true);

    ob.enqueue({ kind: "upsert", table: "workout_sessions", row: { id: "s6", performed_on: "2026-12-01", started_at: "2026-12-01T18:00:00Z" } });
    await ob.flush();
    expect(ob.getFailed()).toHaveLength(0);
    expect(server.sessions.get("s6")).toMatchObject({ ended_at: "2026-12-01T19:00:00.000Z" });
  });
});

describe("nunca se borra nada automáticamente", () => {
  it("sin tope de rechazados: 80 rechazos se conservan todos", async () => {
    const ob = await fresh();
    for (let i = 0; i < 80; i++) {
      ob.enqueue({ kind: "upsert", table: "workout_sets", row: { id: `x${i}`, session_id: null } });
    }
    // Todas fallan con 23503 en el simulador (session_id nulo no existe) y no hay sesión que recuperar.
    await ob.flush();
    expect(ob.getFailed().length + ob.getPending().length).toBe(80);
  });

  it("si el JSON guardado está dañado, se conserva una copia antes de seguir", async () => {
    store.set("gt.outbox.v1", "{esto no es json");
    const ob = await fresh();
    expect(ob.getPending()).toEqual([]);
    const backups = [...store.keys()].filter((k) => k.startsWith("gt.outbox.v1.backup."));
    expect(backups).toHaveLength(1);
    expect(store.get(backups[0])).toBe("{esto no es json");
  });
});
