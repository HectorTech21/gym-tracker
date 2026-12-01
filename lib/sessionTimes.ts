/**
 * Horas de inicio y fin para "Marcar como terminado" (sesiones sin ended_at).
 * Se trabaja en hora LOCAL del móvil sobre la fecha del entreno (performed_on).
 */

/** "2026-12-01T17:05:00Z" → "18:05" (hora local). */
export function toLocalHHMM(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Fecha local YYYY-MM-DD de un instante. */
function localDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Fecha del entreno + "HH:MM" local → ISO (UTC). */
export function combineLocal(dateISO: string, hhmm: string): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).toISOString();
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const fromMinutes = (min: number) => {
  const m = Math.max(0, Math.min(23 * 60 + 59, min));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const DEFAULT_START = "18:00";
const DEFAULT_LENGTH_MIN = 75;

/**
 * Valores por defecto razonables:
 * - inicio: la hora de inicio guardada si es de ese mismo día; si no, 18:00;
 * - fin: la hora de la última serie si es de ese día y posterior al inicio
 *   (y como mucho 5 h después); si no, inicio + 75 min.
 */
export function defaultFinishTimes(
  session: { performed_on: string; started_at: string },
  setTimes: string[],
): { start: string; end: string } {
  const start = localDate(session.started_at) === session.performed_on ? toLocalHHMM(session.started_at) : DEFAULT_START;
  const sameDay = setTimes.filter((t) => !Number.isNaN(Date.parse(t)) && localDate(t) === session.performed_on);
  const last = sameDay.length ? toLocalHHMM(sameDay.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b))) : null;
  const span = last ? toMinutes(last) - toMinutes(start) : -1;
  const end = last && span >= 10 && span <= 5 * 60 ? last : fromMinutes(toMinutes(start) + DEFAULT_LENGTH_MIN);
  return { start, end };
}

/** Valida y devuelve los instantes ISO, o un mensaje de error. */
export function finishTimesToISO(
  performedOn: string,
  start: string,
  end: string,
): { started_at: string; ended_at: string } | { error: string } {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return { error: "Pon la hora de inicio y la de fin." };
  const minutes = toMinutes(end) - toMinutes(start);
  if (minutes <= 0) return { error: "La hora de fin tiene que ser posterior a la de inicio." };
  if (minutes > 5 * 60) return { error: "Más de 5 horas no parece un entreno: revisa las horas." };
  return { started_at: combineLocal(performedOn, start), ended_at: combineLocal(performedOn, end) };
}
