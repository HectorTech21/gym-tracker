import { describe, expect, it } from "vitest";
import {
  aggregateDays,
  buildWeeks,
  levelFor,
  mergeSessions,
  streakStats,
  weeklyTarget,
  type TrainingSession,
} from "./calendar";

let n = 0;
const ses = (date: string, sets = 20, extra: Partial<TrainingSession> = {}): TrainingSession => ({
  session_id: `s${n++}`,
  performed_on: date,
  finished: true,
  sets,
  ...extra,
});
/** 4 entrenos (L, M, J, V) en la semana que empieza en `monday`. */
const fullWeek = (monday: string) => {
  const [y, m, d] = monday.split("-").map(Number);
  return [0, 1, 3, 4].map((k) => ses(new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10)));
};

describe("niveles de color", () => {
  it("gris sin entreno y 4 verdes según las series", () => {
    expect(levelFor(0, false)).toBe(0);
    expect(levelFor(0, true)).toBe(1); // terminada sin series: cuenta como entreno
    expect(levelFor(8, true)).toBe(1);
    expect(levelFor(9, true)).toBe(2);
    expect(levelFor(15, true)).toBe(2);
    expect(levelFor(16, true)).toBe(3);
    expect(levelFor(21, true)).toBe(3);
    expect(levelFor(22, true)).toBe(4);
    expect(levelFor(40, true)).toBe(4);
  });
});

describe("objetivo semanal desde las rutinas", () => {
  it("suma los días asignados de las rutinas activas", () => {
    expect(weeklyTarget([{ weekdays: [1, 4] }, { weekdays: [2, 5] }])).toBe(4);
    expect(weeklyTarget([{ weekdays: [1, 4] }, { weekdays: [2, 5], archived_at: "2026-01-01" }])).toBe(2);
    expect(weeklyTarget([{ weekdays: [] }])).toBe(0);
  });
});

describe("racha por semanas", () => {
  const today = "2026-12-02"; // miércoles; semana actual = 30 nov

  it("semanas completas seguidas; la actual incompleta NO rompe", () => {
    const s = [...fullWeek("2026-11-16"), ...fullWeek("2026-11-23"), ses("2026-11-30"), ses("2026-12-01")];
    const r = streakStats(s, 4, today);
    expect(r).toMatchObject({ current: 2, best: 2, thisWeek: 2 });
  });

  it("la semana actual suma en cuanto cumple el objetivo", () => {
    const s = [...fullWeek("2026-11-23"), ...[0, 1, 2, 2].map(() => ses("2026-12-01"))]; // 4 entrenos esta semana
    expect(streakStats(s, 4, today).current).toBe(2);
  });

  it("una semana con menos entrenos rompe la racha", () => {
    const s = [...fullWeek("2026-11-09"), ...fullWeek("2026-11-16"), ses("2026-11-23"), ses("2026-11-24"), ses("2026-11-26")];
    const r = streakStats(s, 4, today);
    expect(r.current).toBe(0);
    expect(r.best).toBe(2);
  });

  it("dos sesiones el mismo día cuentan como dos entrenos", () => {
    const s = [ses("2026-11-23"), ses("2026-11-23"), ses("2026-11-24"), ses("2026-11-26")];
    expect(streakStats(s, 4, today).current).toBe(1);
  });

  it("mejor racha en el historial y entrenos de este mes", () => {
    const s = [
      ...fullWeek("2026-10-05"),
      ...fullWeek("2026-10-12"),
      ...fullWeek("2026-10-19"), // 3 seguidas
      ses("2026-10-26"),
      ...fullWeek("2026-11-23"),
      ses("2026-12-01"),
      ses("2026-12-02"),
    ];
    const r = streakStats(s, 4, today);
    expect(r).toMatchObject({ current: 1, best: 3, thisMonth: 2 });
  });

  it("sin días asignados no hay racha", () => {
    expect(streakStats(fullWeek("2026-11-23"), 0, today)).toMatchObject({ current: 0, best: 0 });
  });

  it("objetivo distinto (sale de las rutinas): 2 por semana", () => {
    const s = [ses("2026-11-17"), ses("2026-11-20"), ses("2026-11-24"), ses("2026-11-27")];
    expect(streakStats(s, 2, today).current).toBe(2);
  });
});

describe("combinación con la cola offline y días", () => {
  it("añade sesiones que solo están en el móvil y suma series pendientes de una que ya existe", () => {
    const server = [ses("2026-12-01", 10, { session_id: "a" })];
    const merged = mergeSessions(server, [
      { id: "a", performed_on: "2026-12-01", sets: 19 },
      { id: "b", performed_on: "2026-12-02", sets: 6 },
      { id: "c", performed_on: "2026-12-02", sets: 0 }, // sin series: no cuenta
    ]);
    expect(merged).toEqual([
      expect.objectContaining({ session_id: "a", sets: 19 }),
      { session_id: "b", performed_on: "2026-12-02", finished: false, sets: 6, pending: true },
    ]);
  });

  it("agrupa por día y abre la sesión con más series", () => {
    const days = aggregateDays([ses("2026-12-01", 5, { session_id: "x" }), ses("2026-12-01", 18, { session_id: "y" })]);
    expect(days.get("2026-12-01")).toEqual({ date: "2026-12-01", sets: 23, sessions: 2, topSessionId: "y", topPending: false });
  });
});

describe("semanas del calendario", () => {
  it("termina en la semana actual, de lunes a domingo, sin días futuros", () => {
    const weeks = buildWeeks("2026-12-02", 26);
    expect(weeks).toHaveLength(26);
    const last = weeks[25];
    expect(last.weekStart).toBe("2026-11-30");
    expect(last.days).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", null, null, null, null]);
    expect(weeks[0].weekStart).toBe("2026-06-08");
  });

  it("etiqueta el mes en la columna donde empieza", () => {
    const weeks = buildWeeks("2026-12-02", 10);
    const labels = weeks.filter((w) => w.monthLabel).map((w) => [w.weekStart, w.monthLabel]);
    expect(labels).toEqual([
      ["2026-09-28", "oct"], // contiene el 1 de octubre
      ["2026-10-26", "nov"],
      ["2026-11-30", "dic"],
    ]);
  });
});
