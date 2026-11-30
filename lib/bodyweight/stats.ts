/**
 * Estadísticas de peso corporal por semana ISO (lunes-domingo).
 */
export interface WeighIn {
  measured_on: string; // YYYY-MM-DD
  weight_kg: number;
}

export interface WeekStat {
  weekStart: string; // lunes, YYYY-MM-DD
  avg: number;
  count: number;
  delta: number | null; // respecto a la semana natural anterior (si tiene datos)
}

function toUTC(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Lunes de la semana de una fecha YYYY-MM-DD. */
export function weekStartOf(iso: string): string {
  const t = toUTC(iso);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // 0 = lunes
  return fromUTC(t - dow * 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return fromUTC(toUTC(iso) + days * 86_400_000);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Semanas con datos, de la más reciente a la más antigua. */
export function weeklyStats(rows: WeighIn[]): WeekStat[] {
  const byWeek = new Map<string, number[]>();
  for (const r of rows) {
    const w = weekStartOf(r.measured_on);
    byWeek.set(w, [...(byWeek.get(w) ?? []), r.weight_kg]);
  }
  const weeks = [...byWeek.entries()]
    .map(([weekStart, ws]) => ({
      weekStart,
      avg: round2(ws.reduce((a, b) => a + b, 0) / ws.length),
      count: ws.length,
    }))
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
  const byStart = new Map(weeks.map((w) => [w.weekStart, w]));
  return weeks.map((w) => {
    const prev = byStart.get(addDays(w.weekStart, -7));
    return { ...w, delta: prev ? round2(w.avg - prev.avg) : null };
  });
}

export type RateStatus =
  | { kind: "insufficient" }
  | { kind: "slow"; ratePerWeek: number }
  | { kind: "ok"; ratePerWeek: number }
  | { kind: "fast"; ratePerWeek: number };

/**
 * Ritmo de las últimas 2 semanas completas: media de la última semana completa
 * comparada con la de dos semanas antes, dividido entre 2.
 */
export function recentRate(
  rows: WeighIn[],
  todayISO: string,
  rateMin: number,
  rateMax: number,
): RateStatus {
  const stats = weeklyStats(rows);
  const byStart = new Map(stats.map((w) => [w.weekStart, w]));
  const lastComplete = addDays(weekStartOf(todayISO), -7);
  const a = byStart.get(lastComplete);
  const b = byStart.get(addDays(lastComplete, -14));
  if (!a || !b) return { kind: "insufficient" };
  const ratePerWeek = round2((a.avg - b.avg) / 2);
  if (ratePerWeek < rateMin) return { kind: "slow", ratePerWeek };
  if (ratePerWeek > rateMax) return { kind: "fast", ratePerWeek };
  return { kind: "ok", ratePerWeek };
}
