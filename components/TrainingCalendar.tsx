"use client";

/**
 * Calendario de entrenos estilo GitHub: columnas = semanas, filas = días (L a D).
 * 53 semanas con scroll horizontal; se abre pegado a la semana actual.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { Card } from "@/components/ui";
import { fmtLongDay } from "@/lib/format";
import { aggregateDays, buildWeeks, levelFor, weeksLabel, type Level } from "@/lib/training/calendar";
import type { TrainingData } from "@/lib/useTraining";

const CELL = 12;
const GAP = 3;
const WEEKS = 53;
const DAY_LABELS = ["L", "", "X", "", "V", "", ""];

/** Gris oscuro sin entreno; 4 verdes de menos a más series. */
export const LEVEL_CLASSES: Record<Level, string> = {
  0: "bg-surface-2",
  1: "bg-accent/25",
  2: "bg-accent/50",
  3: "bg-accent/75",
  4: "bg-accent",
};

export function TrainingCalendar({ data }: { data: TrainingData }) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const weeks = useMemo(() => buildWeeks(data.todayISO, WEEKS), [data.todayISO]);
  const days = useMemo(() => aggregateDays(data.sessions), [data.sessions]);
  const { stats } = data;

  // Empezar mostrando la semana actual (a la derecha).
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [weeks]);

  function open(date: string) {
    const d = days.get(date);
    if (!d) return; // día sin entreno: no hace nada
    // Si solo está en el móvil (pendiente de subir), su detalle aún no existe en el servidor.
    router.push(d.topPending ? "/ajustes" : `/historial/${d.topSessionId}`);
  }

  const width = WEEKS * (CELL + GAP) - GAP;

  return (
    <Card className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-bg p-2">
          <div className="text-xs text-muted">Racha</div>
          <div className="tabular text-xl font-bold">🔥 {stats.current}</div>
          <div className="text-[11px] text-muted">{stats.current === 1 ? "semana" : "semanas"}</div>
        </div>
        <div className="rounded-2xl bg-bg p-2">
          <div className="text-xs text-muted">Mejor racha</div>
          <div className="tabular text-xl font-bold">{stats.best}</div>
          <div className="text-[11px] text-muted">{stats.best === 1 ? "semana" : "semanas"}</div>
        </div>
        <div className="rounded-2xl bg-bg p-2">
          <div className="text-xs text-muted">Este mes</div>
          <div className="tabular text-xl font-bold">{stats.thisMonth}</div>
          <div className="text-[11px] text-muted">{stats.thisMonth === 1 ? "entreno" : "entrenos"}</div>
        </div>
      </div>

      {stats.target > 0 ? (
        <p className="text-xs text-muted">
          Esta semana: <span className="tabular font-semibold text-ink">{stats.thisWeek}/{stats.target}</span> entrenos. Una
          semana cuenta para la racha con {stats.target} o más.
        </p>
      ) : (
        <p className="text-xs text-drop">Asigna días a tus rutinas (Ajustes → Rutinas) para calcular la racha.</p>
      )}

      <div className="flex gap-1.5">
        {/* Días de la semana (fijos a la izquierda) */}
        <div className="shrink-0 pt-4" aria-hidden>
          {DAY_LABELS.map((l, i) => (
            <div key={i} className="text-[10px] leading-none text-muted" style={{ height: CELL, marginBottom: i < 6 ? GAP : 0 }}>
              {l}
            </div>
          ))}
        </div>

        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          <div style={{ width }}>
            {/* Meses */}
            <div className="relative h-4" aria-hidden>
              {weeks.map((w, i) =>
                w.monthLabel ? (
                  <span key={w.weekStart} className="absolute top-0 text-[10px] leading-none text-muted" style={{ left: i * (CELL + GAP) }}>
                    {w.monthLabel}
                  </span>
                ) : null,
              )}
            </div>
            {/* Cuadrícula */}
            <div className="flex" style={{ gap: GAP }} role="grid" aria-label="Calendario de entrenos">
              {weeks.map((w) => (
                <div key={w.weekStart} className="flex flex-col" style={{ gap: GAP }} role="row">
                  {w.days.map((date, k) => {
                    if (!date) return <div key={k} style={{ width: CELL, height: CELL }} />;
                    const d = days.get(date);
                    const level = levelFor(d?.sets ?? 0, Boolean(d));
                    const label = d
                      ? `${fmtLongDay(date)}: ${d.sets} series${d.sessions > 1 ? ` en ${d.sessions} sesiones` : ""}`
                      : `${fmtLongDay(date)}: sin entreno`;
                    return (
                      <button
                        key={date}
                        type="button"
                        role="gridcell"
                        aria-label={label}
                        title={label}
                        disabled={!d}
                        onClick={() => open(date)}
                        className={`rounded-[3px] ${LEVEL_CLASSES[level]} ${date === data.todayISO ? "ring-1 ring-ink/60" : ""}`}
                        style={{ width: CELL, height: CELL }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted">
        <span>{data.fromCache ? "Sin conexión: datos guardados" : weeksLabel(WEEKS) + " · desliza para ver más"}</span>
        <span className="flex items-center gap-1">
          Menos
          {([0, 1, 2, 3, 4] as Level[]).map((l) => (
            <span key={l} className={`inline-block rounded-[3px] ${LEVEL_CLASSES[l]}`} style={{ width: CELL, height: CELL }} />
          ))}
          Más
        </span>
      </div>
    </Card>
  );
}
