import { describe, expect, it } from "vitest";
import { recentRate, weekStartOf, weeklyStats } from "./stats";

describe("weekStartOf", () => {
  it("devuelve el lunes", () => {
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30"); // lunes
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30"); // domingo
    expect(weekStartOf("2026-12-02")).toBe("2026-11-30");
  });
});

describe("weeklyStats", () => {
  it("media y variación semanal", () => {
    const s = weeklyStats([
      { measured_on: "2026-11-16", weight_kg: 73 },
      { measured_on: "2026-11-19", weight_kg: 73.2 },
      { measured_on: "2026-11-24", weight_kg: 73.3 },
      { measured_on: "2026-11-26", weight_kg: 73.5 },
    ]);
    expect(s).toEqual([
      { weekStart: "2026-11-23", avg: 73.4, count: 2, delta: 0.3 },
      { weekStart: "2026-11-16", avg: 73.1, count: 2, delta: null },
    ]);
  });
});

describe("recentRate", () => {
  const rows = (a: number, b: number) => [
    { measured_on: "2026-11-09", weight_kg: a }, // semana del 9 (dos antes)
    { measured_on: "2026-11-23", weight_kg: b }, // última semana completa (23)
  ];
  it("avisa si sube menos de 0,25 kg/semana", () => {
    expect(recentRate(rows(73, 73.3), "2026-12-02", 0.25, 0.5)).toEqual({ kind: "slow", ratePerWeek: 0.15 });
  });
  it("ok dentro del rango", () => {
    expect(recentRate(rows(73, 73.8), "2026-12-02", 0.25, 0.5)).toEqual({ kind: "ok", ratePerWeek: 0.4 });
  });
  it("rápido por encima", () => {
    expect(recentRate(rows(73, 74.4), "2026-12-02", 0.25, 0.5).kind).toBe("fast");
  });
  it("sin datos suficientes", () => {
    expect(recentRate([{ measured_on: "2026-11-23", weight_kg: 73 }], "2026-12-02", 0.25, 0.5).kind).toBe(
      "insufficient",
    );
  });
});
