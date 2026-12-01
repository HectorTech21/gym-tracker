import { describe, expect, it } from "vitest";
import { combineLocal, defaultFinishTimes, finishTimesToISO, toLocalHHMM } from "./sessionTimes";

const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).toISOString();

describe("horas para marcar como terminado", () => {
  it("convierte entre hora local y ISO", () => {
    const iso = combineLocal("2026-12-01", "18:05");
    expect(toLocalHHMM(iso)).toBe("18:05");
    expect(new Date(iso).getDate()).toBe(1);
  });

  it("por defecto: inicio guardado y fin = última serie del mismo día", () => {
    const t = defaultFinishTimes({ performed_on: "2026-12-01", started_at: at(2026, 12, 1, 17, 30) }, [
      at(2026, 12, 1, 17, 40),
      at(2026, 12, 1, 18, 45),
    ]);
    expect(t).toEqual({ start: "17:30", end: "18:45" });
  });

  it("series subidas de golpe (sin horas útiles): fin = inicio + 75 min", () => {
    const t = defaultFinishTimes({ performed_on: "2026-12-01", started_at: at(2026, 12, 1, 18, 0) }, [
      at(2026, 12, 1, 18, 2),
      at(2026, 12, 1, 18, 2),
    ]);
    expect(t).toEqual({ start: "18:00", end: "19:15" });
  });

  it("inicio guardado de otro día: 18:00 por defecto", () => {
    const t = defaultFinishTimes({ performed_on: "2026-12-01", started_at: at(2026, 12, 3, 9, 0) }, []);
    expect(t).toEqual({ start: "18:00", end: "19:15" });
  });

  it("valida: fin posterior al inicio y como mucho 5 h", () => {
    expect(finishTimesToISO("2026-12-01", "18:00", "17:00")).toHaveProperty("error");
    expect(finishTimesToISO("2026-12-01", "18:00", "18:00")).toHaveProperty("error");
    expect(finishTimesToISO("2026-12-01", "08:00", "14:00")).toHaveProperty("error");
    const ok = finishTimesToISO("2026-12-01", "17:15", "18:30");
    expect(ok).toEqual({ started_at: combineLocal("2026-12-01", "17:15"), ended_at: combineLocal("2026-12-01", "18:30") });
  });
});
