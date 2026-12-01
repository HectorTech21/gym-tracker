const kgFmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const kg1Fmt = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedFmt = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

export const fmtKg = (n: number) => kgFmt.format(n);
export const fmtKg1 = (n: number) => kg1Fmt.format(n);
export const fmtSigned = (n: number) => signedFmt.format(n);

/** "62,5" o "62.5" → 62.5; null si no es un número válido. */
export function parseDecimal(s: string): number | null {
  const n = Number(s.replace(",", ".").trim());
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
}

/** Fecha local en formato YYYY-MM-DD (no UTC). */
export function localDateISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Día ISO de la semana: 1 = lunes … 7 = domingo. */
export function isoWeekday(d = new Date()): number {
  return ((d.getDay() + 6) % 7) + 1;
}

/** Parsea YYYY-MM-DD como fecha local (mediodía para evitar saltos de horario). */
export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

const dayFmt = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });

export const fmtDay = (iso: string) => dayFmt.format(parseLocalDate(iso));
export const fmtLongDay = (iso: string) => longDayFmt.format(parseLocalDate(iso));

export const WEEKDAY_SHORT = ["L", "M", "X", "J", "V", "S", "D"];
export const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** 3720 → "1 h 02 min"; 2700 → "45 min". */
export function fmtHours(totalSeconds: number): string {
  const m = Math.round(totalSeconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

/** 4320 → "1 h 12 m"; 2700 → "45 min" (cabe en una tarjeta estrecha). */
export function fmtHoursShort(totalSeconds: number): string {
  const m = Math.round(totalSeconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m` : `${m} min`;
}

/** Primera letra en mayúscula: "mar, 1 dic" → "Mar, 1 dic". */
export function capFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function uuid(): string {
  return crypto.randomUUID();
}
