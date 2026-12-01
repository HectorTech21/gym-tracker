/**
 * Calendario de entrenos (estilo GitHub) y racha por semanas. Funciones puras.
 * Las fechas son YYYY-MM-DD locales (performed_on); las semanas van de lunes a domingo.
 */
import { addDays, weekStartOf } from "../bodyweight/stats";

/** Una sesión que cuenta como entreno (terminada o con series, también pendientes de subir). */
export interface TrainingSession {
  session_id: string;
  performed_on: string;
  finished: boolean;
  sets: number;
  /** Solo está en el móvil (cola offline), aún no en el servidor. */
  pending?: boolean;
}

export interface DayStat {
  date: string;
  sets: number;
  sessions: number;
  /** Sesión que se abre al tocar el día (la de más series). */
  topSessionId: string;
  topPending: boolean;
}

export type Level = 0 | 1 | 2 | 3 | 4;

/** Umbrales de series por día para los 4 niveles de verde (un día normal: ~19–23 series). */
export const LEVEL_THRESHOLDS = [1, 9, 16, 22] as const;

export function levelFor(sets: number, trained: boolean): Level {
  if (!trained) return 0;
  if (sets >= LEVEL_THRESHOLDS[3]) return 4;
  if (sets >= LEVEL_THRESHOLDS[2]) return 3;
  if (sets >= LEVEL_THRESHOLDS[1]) return 2;
  return 1; // entrenó (aunque sea terminada sin series): al menos el nivel más claro
}

/** Une las sesiones del servidor con las que solo están en la cola del móvil. */
export function mergeSessions(
  server: TrainingSession[],
  local: { id: string; performed_on: string; sets: number }[],
): TrainingSession[] {
  const byId = new Map(server.map((s) => [s.session_id, s]));
  for (const l of local) {
    const s = byId.get(l.id);
    if (s) {
      // Ya está en el servidor: puede tener series aún sin subir.
      byId.set(l.id, { ...s, sets: Math.max(s.sets, l.sets) });
    } else if (l.sets > 0) {
      byId.set(l.id, { session_id: l.id, performed_on: l.performed_on, finished: false, sets: l.sets, pending: true });
    }
  }
  return [...byId.values()];
}

export function aggregateDays(sessions: TrainingSession[]): Map<string, DayStat> {
  const days = new Map<string, DayStat>();
  const best = new Map<string, number>();
  for (const s of sessions) {
    const d = days.get(s.performed_on);
    if (!d) {
      days.set(s.performed_on, { date: s.performed_on, sets: s.sets, sessions: 1, topSessionId: s.session_id, topPending: Boolean(s.pending) });
      best.set(s.performed_on, s.sets);
      continue;
    }
    d.sets += s.sets;
    d.sessions += 1;
    if (s.sets > (best.get(s.performed_on) ?? -1)) {
      best.set(s.performed_on, s.sets);
      d.topSessionId = s.session_id;
      d.topPending = Boolean(s.pending);
    }
  }
  return days;
}

/** Entrenos por semana objetivo: suma de días asignados en las rutinas activas. */
export function weeklyTarget(routines: { weekdays: number[]; archived_at?: string | null }[]): number {
  return routines.filter((r) => !r.archived_at).reduce((n, r) => n + new Set(r.weekdays).size, 0);
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

export interface CalendarWeek {
  weekStart: string;
  /** 7 días de lunes a domingo; null = día futuro (no se pinta). */
  days: (string | null)[];
  /** Mes a mostrar encima de esta columna (cuando empieza un mes). */
  monthLabel: string | null;
}

/** Las últimas `nWeeks` semanas terminando en la actual (de la más antigua a la actual). */
export function buildWeeks(todayISO: string, nWeeks: number): CalendarWeek[] {
  const current = weekStartOf(todayISO);
  const weeks: CalendarWeek[] = [];
  for (let i = nWeeks - 1; i >= 0; i--) {
    const weekStart = addDays(current, -7 * i);
    const days = Array.from({ length: 7 }, (_, k) => {
      const d = addDays(weekStart, k);
      return d > todayISO ? null : d;
    });
    weeks.push({ weekStart, days, monthLabel: null });
  }
  // Etiqueta de mes en la semana que contiene el día 1 (y en la primera columna).
  let lastMonth = -1;
  weeks.forEach((w, i) => {
    const firstOfMonth = w.days.find((d) => d && d.endsWith("-01"));
    const ref = firstOfMonth ?? (i === 0 ? w.weekStart : null);
    if (!ref) return;
    const month = Number(ref.slice(5, 7)) - 1;
    if (month !== lastMonth) {
      // No poner la del principio si el mes siguiente empieza en la columna de al lado (se solaparían).
      if (i === 0 && !firstOfMonth && weeks[1]?.days.some((d) => d?.endsWith("-01"))) return;
      w.monthLabel = MONTHS[month];
      lastMonth = month;
    }
  });
  return weeks;
}

export interface StreakStats {
  current: number;
  best: number;
  thisWeek: number;
  thisMonth: number;
  target: number;
}

/**
 * Racha por semanas: una semana cuenta si tiene al menos `target` entrenos.
 * La semana actual suma si ya cumple, y no rompe la racha mientras no termine.
 */
export function streakStats(sessions: TrainingSession[], target: number, todayISO: string): StreakStats {
  const perWeek = new Map<string, number>();
  for (const s of sessions) {
    if (s.performed_on > todayISO) continue;
    const w = weekStartOf(s.performed_on);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const currentWeek = weekStartOf(todayISO);
  const thisWeek = perWeek.get(currentWeek) ?? 0;
  const month = todayISO.slice(0, 7);
  const thisMonth = sessions.filter((s) => s.performed_on.startsWith(month) && s.performed_on <= todayISO).length;
  if (target <= 0) return { current: 0, best: 0, thisWeek, thisMonth, target };

  const met = (w: string) => (perWeek.get(w) ?? 0) >= target;

  let current = met(currentWeek) ? 1 : 0;
  for (let w = addDays(currentWeek, -7); met(w); w = addDays(w, -7)) current++;

  let best = 0;
  let run = 0;
  const first = [...perWeek.keys()].sort()[0];
  if (first) {
    for (let w = first; w <= currentWeek; w = addDays(w, 7)) {
      if (met(w)) {
        run++;
        best = Math.max(best, run);
      } else if (w !== currentWeek) {
        run = 0;
      }
    }
  }
  return { current, best: Math.max(best, current), thisWeek, thisMonth, target };
}

export function weeksLabel(n: number): string {
  return `${n} ${n === 1 ? "semana" : "semanas"}`;
}
