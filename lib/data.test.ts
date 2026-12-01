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

// Supabase "sin cobertura": toda petición falla como un fetch sin red.
const offline = { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 };
vi.mock("./supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "is", "maybeSingle", "update", "delete", "upsert", "range", "abortSignal"]) {
    chain[m] = () => chain;
  }
  chain.then = (resolve: (v: unknown) => void) => resolve(offline);
  return { supabase: () => ({ from: () => chain, rpc: () => chain }) };
});

beforeEach(() => {
  store.clear();
  vi.resetModules();
});

const routine = { id: "rA", name: "Día A", description: null, weekdays: [1, 4], position: 0, archived_at: null };
const exercise = {
  id: "e1",
  name: "Press",
  primary_muscle_id: 1,
  category: "compound",
  load_type: "per_side",
  weight_increment: 2.5,
  weight_steps: null,
  rep_ranges: [
    [10, 12],
    [6, 8],
    [4, 6],
  ],
  rest_seconds: null,
  notes: null,
  archived_at: null,
};
const cachedBundle = {
  items: [{ id: "ri", routine_id: "rA", exercise_id: "e1", position: 0, working_sets: 3, last_set_dropset: false, rest_seconds: null, notes: null, exercise }],
  last: [
    { exercise_id: "e1", session_id: "old", performed_on: "2026-11-23", set_index: 0, set_type: "effective", weight: 60, reps: 5, rir: null },
  ],
  settings: { rest_compound_s: 150, rest_isolation_s: 90, bw_target_min: 80, bw_target_max: 85, bw_rate_min: 0.25, bw_rate_max: 0.5 },
};

describe("entreno sin cobertura", () => {
  it("un entreno nuevo usa la copia de la rutina", async () => {
    store.set("gt.routine.rA", JSON.stringify(cachedBundle));
    const data = await import("./data");
    const s = data.startSession(routine);
    const { bundle, offline } = await data.fetchWorkoutBundle(s);
    expect(offline).toBe(true);
    expect(bundle.items).toHaveLength(1);
    expect(bundle.last[0].weight).toBe(60);
  });

  it("al terminar, la 'última vez' local se actualiza para el siguiente entreno", async () => {
    store.set("gt.routine.rA", JSON.stringify(cachedBundle));
    const data = await import("./data");
    const s1 = data.startSession(routine);
    data.finishSession(s1, [
      { id: "x", session_id: s1.id, exercise_id: "e1", set_index: 0, set_type: "effective", weight: 62.5, reps: 6, rir: null, is_per_side: true },
    ]);
    const cached = JSON.parse(store.get("gt.routine.rA")!);
    expect(cached.last).toEqual([expect.objectContaining({ exercise_id: "e1", weight: 62.5, reps: 6 })]);
  });

  it("las series pendientes de otra sesión mandan sobre la copia", async () => {
    store.set("gt.routine.rA", JSON.stringify(cachedBundle));
    const data = await import("./data");
    const s1 = data.startSession(routine);
    data.saveSet({ id: "y", session_id: s1.id, exercise_id: "e1", set_index: 0, set_type: "effective", weight: 65, reps: 4, rir: null, is_per_side: true });
    data.discardActiveSession(); // p. ej. se cerró sin pulsar "Terminar"
    const s2 = data.startSession(routine);
    const { bundle } = await data.fetchWorkoutBundle(s2);
    expect(bundle.last).toEqual([expect.objectContaining({ session_id: s1.id, weight: 65, reps: 4 })]);
  });
});

describe("copias offline antiguas", () => {
  it("una copia sin rep_ranges (versión anterior) no rompe el entreno", async () => {
    const old = {
      ...cachedBundle,
      items: [{ ...cachedBundle.items[0], warmup_sets: 2, exercise: { ...exercise, rep_ranges: undefined, scheme: "reverse_pyramid" } }],
    };
    store.set("gt.routine.rA", JSON.stringify(old));
    const data = await import("./data");
    const { bundle } = await data.fetchWorkoutBundle(data.startSession(routine));
    expect(bundle.items[0].exercise.rep_ranges.length).toBeGreaterThan(0);
  });
});

describe("récords sin conexión", () => {
  it("al terminar se guardan marcas y totales en claves NUEVAS y el siguiente entreno las usa sin red", async () => {
    store.set("gt.routine.rA", JSON.stringify(cachedBundle));
    const routineBefore = Object.keys(JSON.parse(store.get("gt.routine.rA")!)).sort();
    const data = await import("./data");
    const s1 = data.startSession(routine);
    data.finishSession(s1, [
      { id: "x", session_id: s1.id, exercise_id: "e1", set_index: 0, set_type: "effective", weight: 62.5, reps: 6, rir: null, is_per_side: true },
      { id: "y", session_id: s1.id, exercise_id: "e1", set_index: 1, set_type: "dropset", weight: 90, reps: 3, rir: null, is_per_side: true },
    ]);
    expect(JSON.parse(store.get("gt.bests.v1")!)).toEqual({ e1: { max_weight: 62.5, max_e1rm: 75, finished_sessions: 1 } });
    expect(JSON.parse(store.get("gt.prevtotals.v1.rA")!)).toMatchObject({ session_id: s1.id, sets: 2, volume: 62.5 * 6 * 2 + 90 * 3 * 2 });
    // Las copias que ya existían mantienen exactamente los mismos campos.
    expect(Object.keys(JSON.parse(store.get("gt.routine.rA")!)).sort()).toEqual(routineBefore);

    const s2 = data.startSession(routine);
    const ctx = await data.fetchRecordContext(s2, ["e1"]); // sin red (mock)
    expect(ctx.bests.e1.max_weight).toBe(62.5);
    expect(ctx.previous?.session_id).toBe(s1.id);
  });
});
