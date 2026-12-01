/** Saludo según la hora local: 6:00–13:59 días, 14:00–20:59 tardes, resto noches. */
export function greetingFor(hour: number): string {
  if (hour >= 6 && hour < 14) return "Buenos días";
  if (hour >= 14 && hour < 21) return "Buenas tardes";
  return "Buenas noches";
}

export function greeting(d: Date, name?: string | null): string {
  const base = greetingFor(d.getHours());
  const n = name?.trim();
  return n ? `${base}, ${n}` : base;
}
