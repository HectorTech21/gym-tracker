import { describe, expect, it } from "vitest";
import { checkRecord, mergeBests, sessionRecords, type Best } from "./records";
import { e1rmOf, sessionTotals, setVolume } from "./volume";
import { buildSummary } from "./summary";
import { QUOTES, quoteOfDay } from "../quotes";
import { greeting, greetingFor } from "../greeting";

const eff = (weight: number, reps: number) => ({ set_type: "effective" as const, weight, reps });
const best = (max_weight: number | null, max_e1rm: number | null, finished_sessions = 1): Best => ({
  max_weight,
  max_e1rm,
  finished_sessions,
});

describe("1RM (Epley)", () => {
  it("peso × (1 + reps/30), solo de 1 a 12 reps", () => {
    expect(e1rmOf(70, 6)).toBe(84);
    expect(e1rmOf(60, 10)).toBe(80);
    expect(e1rmOf(100, 1)).toBe(103.33);
    expect(e1rmOf(65, 13)).toBeNull();
    expect(e1rmOf(65, 0)).toBeNull();
  });
});

describe("récords", () => {
  const b = best(72, 84); // máx. 72 kg, mejor 1RM 84

  it("más peso que nunca (con cualquier nº de reps)", () => {
    expect(checkRecord(eff(75, 1), b)?.kinds).toContain("weight");
    expect(checkRecord(eff(75, 15), b)?.kinds).toEqual(["weight"]); // 15 reps: sin 1RM, pero sí récord de peso
  });

  it("mejor 1RM estimado con menos peso", () => {
    expect(checkRecord(eff(70, 8), b)).toMatchObject({ kinds: ["e1rm"], e1rm: 88.67 });
  });

  it("el 1RM solo cuenta en series de ≤12 reps", () => {
    expect(checkRecord(eff(70, 14), b)).toBeNull(); // 1RM teórico 102,7 pero 14 reps
    expect(checkRecord(eff(64, 12), b)?.kinds).toEqual(["e1rm"]); // 64 × 1,4 = 89,6 > 84
  });

  it("igualar no es récord", () => {
    expect(checkRecord(eff(72, 3), b)).toBeNull(); // mismo peso; 1RM 79,2 < 84
    expect(checkRecord(eff(70, 6), b)).toBeNull(); // 1RM 84 = 84
  });

  it("los dropsets no cuentan", () => {
    expect(checkRecord({ set_type: "dropset", weight: 200, reps: 5 }, b)).toBeNull();
  });

  it("primera vez que se hace el ejercicio: nunca hay récord", () => {
    expect(checkRecord(eff(200, 5), undefined)).toBeNull();
    expect(checkRecord(eff(200, 5), best(null, null, 0))).toBeNull();
  });

  it("sesiones anteriores sin terminar no cuentan (finished_sessions = 0)", () => {
    expect(checkRecord(eff(200, 5), best(50, 60, 0))).toBeNull();
  });

  it("incluye las series anteriores de hoy: el récord se puede encadenar", () => {
    expect(checkRecord(eff(75, 5), b, [eff(74, 5)])?.kinds).toContain("weight");
    expect(checkRecord(eff(73, 5), b, [eff(74, 5)])?.kinds ?? []).not.toContain("weight");
  });

  it("sin 1RM previo con el que comparar, no hay récord de 1RM", () => {
    // Historial solo con series de 13–15 reps
    expect(checkRecord(eff(40, 10), best(50, null))).toBeNull();
  });

  it("sessionRecords numera la serie dentro del ejercicio", () => {
    const sets = [
      { ...eff(60, 11), exercise_id: "e", set_index: 0 },
      { ...eff(70, 8), exercise_id: "e", set_index: 1 }, // 1RM 88,67 > 84
      { ...eff(76, 5), exercise_id: "e", set_index: 2 }, // peso 76 > 72 → récord; su 1RM (88,67) iguala la S2 → no
      { set_type: "dropset" as const, weight: 90, reps: 3, exercise_id: "e", set_index: 3 },
    ];
    const recs = sessionRecords(sets, { e: b });
    expect(recs.map((r) => [r.setNumber, r.kinds])).toEqual([
      [2, ["e1rm"]],
      [3, ["weight"]],
    ]);
  });

  it("mergeBests actualiza marcas y sesiones terminadas al acabar", () => {
    const next = mergeBests({ e: b }, [
      { ...eff(76, 5), exercise_id: "e" },
      { ...eff(60, 14), exercise_id: "e" },
      { ...eff(30, 10), exercise_id: "nuevo" },
    ]);
    expect(next.e).toEqual({ max_weight: 76, max_e1rm: 88.67, finished_sessions: 2 });
    expect(next.nuevo).toEqual({ max_weight: 30, max_e1rm: 40, finished_sessions: 1 });
  });
});

describe("kilos movidos", () => {
  it("peso × reps, ×2 si es por lado; calentamientos fuera; dropsets dentro", () => {
    expect(setVolume({ set_type: "effective", weight: 60, reps: 10, is_per_side: true })).toBe(1200);
    expect(setVolume({ set_type: "effective", weight: 59, reps: 8, is_per_side: false })).toBe(472);
    expect(setVolume({ set_type: "warmup", weight: 40, reps: 10, is_per_side: false })).toBe(0);
    expect(
      sessionTotals([
        { set_type: "effective", weight: 60, reps: 10, is_per_side: true },
        { set_type: "dropset", weight: 20, reps: 12, is_per_side: false },
        { set_type: "warmup", weight: 40, reps: 10, is_per_side: false },
      ]),
    ).toEqual({ sets: 2, volume: 1440 });
  });
});

describe("resumen", () => {
  const session = {
    id: "s",
    routine_name: "Día A",
    performed_on: "2026-12-01",
    started_at: "2026-12-01T17:00:00Z",
    ended_at: "2026-12-01T18:05:00Z",
  };
  const sets = [
    { set_type: "effective" as const, weight: 60, reps: 10, is_per_side: true, exercise_id: "e", set_index: 0 },
    { set_type: "effective" as const, weight: 76, reps: 5, is_per_side: true, exercise_id: "e", set_index: 1 },
  ];

  it("duración, totales, récords y comparación con la sesión anterior", () => {
    const s = buildSummary({
      session,
      sets,
      exerciseNames: { e: "Press inclinado" },
      bests: { e: best(72, 84) },
      previous: { session_id: "p", performed_on: "2026-11-27", sets: 3, volume: 2000 },
    });
    expect(s.durationSec).toBe(3900);
    expect(s.sets).toBe(2);
    expect(s.volume).toBe(1200 + 760);
    expect(s.records).toEqual([
      { exercise: "Press inclinado", setNumber: 2, weight: 76, reps: 5, e1rm: 88.67, kinds: ["weight", "e1rm"], perSide: true },
    ]);
    expect(s.delta).toEqual({ sets: -1, volume: -40 });
  });

  it("sin sesión anterior: sin comparación; duración absurda: sin duración", () => {
    const s = buildSummary({
      session: { ...session, ended_at: "2026-12-03T18:00:00Z" },
      sets,
      exerciseNames: {},
      bests: {},
      previous: null,
    });
    expect(s.delta).toBeNull();
    expect(s.durationSec).toBeNull();
    expect(s.records).toEqual([]);
  });
});

describe("resumen de una sesión sin ended_at", () => {
  const base = { id: "s", routine_name: "Día B", performed_on: "2026-12-01", started_at: "2026-12-01T17:00:00Z", ended_at: null };
  const set = (min: number) => ({
    set_type: "effective" as const,
    weight: 20,
    reps: 10,
    is_per_side: false,
    exercise_id: "e",
    set_index: min,
    created_at: new Date(Date.parse("2026-12-01T17:00:00Z") + min * 60_000).toISOString(),
  });

  it("la duración va de la primera a la última serie", () => {
    const s = buildSummary({ session: base, sets: [set(2), set(30), set(58)], exerciseNames: {}, bests: {}, previous: null });
    expect(s.durationSec).toBe(56 * 60);
    expect(s.durationFromSets).toBe(true);
    expect(s.finished).toBe(false);
  });

  it("series subidas de golpe (recuperadas): sin duración en vez de una falsa", () => {
    const s = buildSummary({ session: base, sets: [set(0), set(0), set(1)], exerciseNames: {}, bests: {}, previous: null });
    expect(s.durationSec).toBeNull();
  });
});

describe("frase del día y saludo", () => {
  it("hay al menos 60 frases, todas distintas y cortas", () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(QUOTES).size).toBe(QUOTES.length);
    expect(QUOTES.every((q) => q.length <= 70)).toBe(true);
  });

  it("la misma durante todo el día y distinta al día siguiente", () => {
    const morning = new Date(2026, 11, 1, 0, 1);
    const night = new Date(2026, 11, 1, 23, 59);
    const next = new Date(2026, 11, 2, 0, 1);
    expect(quoteOfDay(morning)).toBe(quoteOfDay(night));
    expect(quoteOfDay(next)).not.toBe(quoteOfDay(morning));
  });

  it("recorre todas las frases antes de repetir", () => {
    const seen = new Set<string>();
    for (let i = 0; i < QUOTES.length; i++) seen.add(quoteOfDay(new Date(2026, 0, 1 + i, 12)));
    expect(seen.size).toBe(QUOTES.length);
  });

  it("saludo según la hora", () => {
    expect(greetingFor(5)).toBe("Buenas noches");
    expect(greetingFor(6)).toBe("Buenos días");
    expect(greetingFor(13)).toBe("Buenos días");
    expect(greetingFor(14)).toBe("Buenas tardes");
    expect(greetingFor(20)).toBe("Buenas tardes");
    expect(greetingFor(21)).toBe("Buenas noches");
    expect(greeting(new Date(2026, 11, 1, 9), " Héctor ")).toBe("Buenos días, Héctor");
    expect(greeting(new Date(2026, 11, 1, 22), "")).toBe("Buenas noches");
  });
});
