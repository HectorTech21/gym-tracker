import { describe, expect, it } from "vitest";
import { buildPlan, doubleProgression, rangesLabel, repRange, type PlanExercise, type SimpleSet } from "./plan";
import { stepDown, stepUp } from "./weights";

const plates = { weight_increment: 2.5, weight_steps: null };
const stack = { weight_increment: 7, weight_steps: null };

const basico: PlanExercise = {
  ...plates,
  rep_ranges: [
    [10, 12],
    [6, 8],
    [4, 6],
  ],
};
const jalon: PlanExercise = { ...basico, ...stack };
const aislamiento: PlanExercise = {
  ...plates,
  rep_ranges: [
    [12, 15],
    [10, 12],
    [8, 10],
  ],
};

const eff = (weight: number, reps: number): SimpleSet => ({ set_type: "effective", weight, reps });

describe("weights", () => {
  it("sube y baja por incremento", () => {
    expect(stepUp(62.5, plates)).toBe(65);
    expect(stepUp(59, stack)).toBe(66);
    expect(stepDown(52, stack)).toBe(45);
    expect(stepDown(1, plates)).toBe(0);
  });
  it("respeta los escalones de la pila si existen", () => {
    const cfg = { weight_increment: 7, weight_steps: [45, 52, 59, 66, 73] };
    expect(stepUp(59, cfg)).toBe(66);
    expect(stepUp(73, cfg)).toBe(80);
    expect(stepDown(59, cfg)).toBe(52);
  });
});

describe("doble progresión", () => {
  it("sube peso al llegar al tope y vuelve al mínimo de reps", () => {
    expect(doubleProgression({ weight: 65, reps: 6 }, [4, 6], plates)).toEqual({ weight: 67.5, reps: 4, reason: "up" });
  });
  it("mismo peso y +1 rep si no", () => {
    expect(doubleProgression({ weight: 65, reps: 4 }, [4, 6], plates)).toEqual({ weight: 65, reps: 5, reason: "rep" });
  });
  it("si no llegó al mínimo, apunta al mínimo", () => {
    expect(doubleProgression({ weight: 65, reps: 2 }, [4, 6], plates).reps).toBe(4);
  });
  it("si se pasó del tope, también sube", () => {
    expect(doubleProgression({ weight: 30, reps: 17 }, [12, 15], plates)).toMatchObject({ weight: 32.5, reps: 12 });
  });
});

describe("rangos", () => {
  it("cada serie tiene su rango y las de sobra repiten el último", () => {
    expect([0, 1, 2, 3].map((i) => repRange(basico, i))).toEqual([
      [10, 12],
      [6, 8],
      [4, 6],
      [4, 6],
    ]);
    expect(rangesLabel(aislamiento.rep_ranges)).toBe("12–15 · 10–12 · 8–10");
  });
});

describe("buildPlan (pirámide ascendente)", () => {
  const tres = { working_sets: 3, last_set_dropset: false };

  it("sin calentamientos: solo 3 series efectivas con sus rangos", () => {
    const plan = buildPlan(basico, tres, []);
    expect(plan.map((s) => s.type)).toEqual(["effective", "effective", "effective"]);
    expect(plan.map((s) => [s.repMin, s.repMax])).toEqual([
      [10, 12],
      [6, 8],
      [4, 6],
    ]);
  });

  it("primera vez: sin sugerencias", () => {
    expect(buildPlan(basico, tres, []).every((s) => s.suggestion === null)).toBe(true);
  });

  it("doble progresión independiente en cada serie", () => {
    const last = [eff(50, 12), eff(57.5, 7), eff(62.5, 6)];
    const plan = buildPlan(basico, tres, last);
    expect(plan[0].suggestion).toEqual({ weight: 52.5, reps: 10, reason: "up" }); // 12 = tope de 10–12
    expect(plan[1].suggestion).toEqual({ weight: 57.5, reps: 8, reason: "rep" }); // 7 < 8
    expect(plan[2].suggestion).toEqual({ weight: 65, reps: 4, reason: "up" }); // 6 = tope de 4–6
    expect(plan[1].last).toEqual(eff(57.5, 7));
  });

  it("jalón con la pila de 7 kg", () => {
    const plan = buildPlan(jalon, tres, [eff(52, 12), eff(59, 8), eff(66, 5)]);
    expect(plan.map((s) => s.suggestion && [s.suggestion.weight, s.suggestion.reps])).toEqual([
      [59, 10],
      [66, 6],
      [66, 6],
    ]);
  });

  it("ignora calentamientos antiguos al comparar series", () => {
    const last = [{ set_type: "warmup" as const, weight: 20, reps: 15 }, eff(50, 11), eff(57.5, 8), eff(62.5, 5)];
    const plan = buildPlan(basico, tres, last);
    expect(plan).toHaveLength(3);
    expect(plan[0].suggestion).toMatchObject({ weight: 50, reps: 12 });
  });

  it("sin historial de una serie concreta: esa serie sin sugerencia", () => {
    const plan = buildPlan(basico, tres, [eff(50, 11), eff(57.5, 7)]);
    expect(plan[1].suggestion).not.toBeNull();
    expect(plan[2].suggestion).toBeNull();
  });

  it("elevaciones laterales Día B: 4 series, la última dropset", () => {
    const item = { working_sets: 4, last_set_dropset: true };
    const last = [eff(25, 15), eff(30, 11), eff(32.5, 9), { set_type: "dropset" as const, weight: 20, reps: 12 }];
    const plan = buildPlan(aislamiento, item, last);
    expect(plan.map((s) => s.type)).toEqual(["effective", "effective", "effective", "dropset"]);
    expect(plan.map((s) => s.repMin)).toEqual([12, 10, 8, null]);
    expect(plan[0].suggestion).toMatchObject({ weight: 27.5, reps: 12, reason: "up" });
    expect(plan[1].suggestion).toMatchObject({ weight: 30, reps: 12, reason: "rep" });
    expect(plan[2].suggestion).toMatchObject({ weight: 32.5, reps: 10, reason: "rep" });
    expect(plan[3].suggestion).toEqual({ weight: 20, reps: 12, reason: "hold" });
  });

  it("laterales: si la última vez fue el Día A (sin dropset), el dropset va sin sugerencia", () => {
    const plan = buildPlan(aislamiento, { working_sets: 4, last_set_dropset: true }, [eff(25, 13), eff(30, 10), eff(32.5, 8)]);
    expect(plan[2].suggestion).toMatchObject({ weight: 32.5, reps: 9 });
    expect(plan[3].suggestion).toBeNull();
  });

  it("laterales Día A después del Día B: el dropset anterior no se usa", () => {
    const last = [eff(25, 13), eff(30, 10), eff(32.5, 8), { set_type: "dropset" as const, weight: 20, reps: 12 }];
    const plan = buildPlan(aislamiento, { working_sets: 3, last_set_dropset: false }, last);
    expect(plan).toHaveLength(3);
    expect(plan[2].suggestion).toMatchObject({ weight: 32.5, reps: 9 });
  });
});
