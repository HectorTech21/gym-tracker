"use client";

import { Card } from "@/components/ui";
import { capFirst, fmtDay, fmtHoursShort, fmtKg } from "@/lib/format";
import type { SessionSummaryData } from "@/lib/training/summary";

// useGrouping "always": en español 4 cifras no se agrupan por defecto (4231 → 4.231).
const intFmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
const signedInt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, signDisplay: "exceptZero", useGrouping: "always" });

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular whitespace-nowrap text-xl font-bold leading-tight">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </Card>
  );
}

function Delta({ value, unit }: { value: number; unit: string }) {
  const color = value > 0 ? "text-accent" : value < 0 ? "text-danger" : "text-muted";
  return (
    <span className={`tabular font-bold ${color}`}>
      {value === 0 ? "=" : signedInt.format(value)} {unit}
    </span>
  );
}

/** Resumen de una sesión (al terminar y desde Historial). Solo para verlo, sin compartir. */
export function SessionSummary({ data }: { data: SessionSummaryData }) {
  return (
    <div className="space-y-4">
      <Card className="border-accent/30 bg-accent/10">
        <div className="text-sm text-accent">{capFirst(fmtDay(data.performedOn))}</div>
        <div className="text-3xl font-bold">{data.routineName}</div>
        <div className="text-muted">{data.finished === false ? "Sin marcar como terminado" : "Entreno terminado"}</div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <Stat
          label="Duración"
          value={data.durationSec != null ? fmtHoursShort(data.durationSec) : "—"}
          sub={data.durationFromSets ? "1.ª → última serie" : undefined}
        />
        <Stat label="Series" value={String(data.sets)} />
        <Stat label="Kilos movidos" value={intFmt.format(data.volume)} sub="kg" />
      </div>

      <Card>
        <h2 className="mb-2 font-bold">Récords</h2>
        {data.records.length === 0 ? (
          <p className="text-sm text-muted">Hoy no hubo récords. Los kilos de hoy suman para el siguiente.</p>
        ) : (
          <ul className="space-y-2">
            {data.records.map((r, i) => (
              <li key={i} className="rounded-2xl bg-bg p-3">
                <div className="font-semibold">
                  <span className="mr-1.5">🔥</span>
                  {r.exercise} <span className="text-muted">· S{r.setNumber}</span>
                </div>
                <div className="tabular text-sm text-drop">
                  {fmtKg(r.weight)} {r.perSide ? "kg/lado" : "kg"} × {r.reps}
                  {r.kinds.includes("weight") && " · más peso que nunca"}
                  {r.kinds.includes("e1rm") && r.e1rm !== null && ` · mejor 1RM (${fmtKg(r.e1rm)} ${r.perSide ? "kg/lado" : "kg"})`}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 font-bold">Comparado con la última vez</h2>
        {data.previous && data.delta ? (
          <>
            <p className="mb-3 text-sm text-muted">
              {data.routineName} del {fmtDay(data.previous.performedOn)}:{" "}
              {data.previous.sets} series · {intFmt.format(data.previous.volume)} kg
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-bg p-3">
                <div className="text-xs text-muted">Kilos movidos</div>
                <Delta value={data.delta.volume} unit="kg" />
              </div>
              <div className="rounded-2xl bg-bg p-3">
                <div className="text-xs text-muted">Series</div>
                <Delta value={data.delta.sets} unit={Math.abs(data.delta.sets) === 1 ? "serie" : "series"} />
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">Es la primera vez que haces este día (o aún no hay otro terminado).</p>
        )}
      </Card>
    </div>
  );
}
