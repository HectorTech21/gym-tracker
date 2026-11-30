/** Configuración de carga de un ejercicio, lo mínimo que necesita el redondeo. */
export interface LoadConfig {
  weight_increment: number;
  weight_steps: number[] | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function sortedSteps(cfg: LoadConfig): number[] | null {
  const steps = cfg.weight_steps?.filter((n) => Number.isFinite(n)) ?? [];
  return steps.length > 0 ? [...steps].sort((a, b) => a - b) : null;
}

/** Siguiente peso hacia arriba (un incremento, o el siguiente escalón de la pila). */
export function stepUp(weight: number, cfg: LoadConfig): number {
  const steps = sortedSteps(cfg);
  if (steps) {
    const next = steps.find((s) => s > weight + 1e-9);
    if (next !== undefined) return next;
  }
  return round2(weight + cfg.weight_increment);
}

/** Peso anterior hacia abajo (para el botón −). Nunca baja de 0. */
export function stepDown(weight: number, cfg: LoadConfig): number {
  const steps = sortedSteps(cfg);
  if (steps) {
    const prev = [...steps].reverse().find((s) => s < weight - 1e-9);
    if (prev !== undefined) return prev;
    if (weight > steps[0]) return steps[0];
  }
  return Math.max(0, round2(weight - cfg.weight_increment));
}
