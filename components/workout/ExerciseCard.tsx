"use client";

import type { PlannedSlot } from "@/lib/training/plan";
import { rangesLabel, reasonLabel } from "@/lib/training/plan";
import { fmtDay, fmtKg } from "@/lib/format";
import type { LastSet, WorkoutSet } from "@/lib/types";
import type { WorkoutItem } from "@/lib/data";

export interface SlotRow {
  key: string;
  slot: PlannedSlot | null; // null = serie extra fuera del plan
  logged: WorkoutSet | null;
}

const typeStyle = {
  warmup: "text-warmup",
  effective: "text-accent",
  dropset: "text-drop",
} as const;

function slotLabel(row: SlotRow): string {
  const s = row.slot;
  if (!s) return row.logged?.set_type === "dropset" ? "Drop" : "Extra";
  if (s.type === "dropset") return "Drop";
  return `S${s.groupIndex + 1}`;
}

export function ExerciseCard({
  item,
  rows,
  last,
  currentKey,
  onQuickLog,
  onOpen,
  onAddExtra,
}: {
  item: WorkoutItem;
  rows: SlotRow[];
  last: LastSet[];
  currentKey: string | null;
  onQuickLog: (row: SlotRow) => void;
  onOpen: (row: SlotRow) => void;
  onAddExtra: () => void;
}) {
  const ex = item.exercise;
  const perSide = ex.load_type === "per_side";
  const lastWorking = last; // ya viene sin calentamientos
  const done = rows.filter((r) => r.slot && r.logged).length;
  const planned = rows.filter((r) => r.slot).length;
  const complete = planned > 0 && done >= planned;

  return (
    <section className={`rounded-3xl border bg-surface ${complete ? "border-line opacity-70" : "border-line"}`}>
      <div className="px-4 pt-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold leading-tight">{ex.name}</h2>
          <span className="tabular shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted">
            {done}/{planned}
          </span>
        </div>
        <div className="mt-1 text-xs text-muted">
          {ex.category === "compound" ? "Básico" : "Aislamiento"} · {rangesLabel(ex.rep_ranges)}
          {perSide && " · peso por lado"}
          {item.notes && ` · ${item.notes}`}
        </div>
        <div className="mt-2 rounded-2xl bg-bg px-3 py-2 text-sm">
          {lastWorking.length > 0 ? (
            <>
              <span className="text-muted">Última vez ({fmtDay(last[0].performed_on)}): </span>
              <span className="tabular">
                {lastWorking.map((s) => `${fmtKg(s.weight)}×${s.reps}${s.set_type === "dropset" ? "ᴰ" : ""}`).join(" · ")}
              </span>
            </>
          ) : (
            <span className="text-muted">Primera vez: apunta tu peso y tus reps.</span>
          )}
        </div>
      </div>

      <ul className="mt-2 divide-y divide-line">
        {rows.map((row) => {
          const s = row.slot;
          const isCurrent = row.key === currentKey;
          const type = row.logged?.set_type ?? s?.type ?? "effective";
          const range = s?.repMin != null ? `${s.repMin}–${s.repMax}` : null;
          return (
            <li key={row.key} className={`flex items-center gap-3 px-4 py-2 ${isCurrent ? "bg-accent/5" : ""}`}>
              <div className={`w-11 shrink-0 text-sm font-bold ${typeStyle[type]}`}>
                {slotLabel(row)}
                {range && <div className="text-[11px] font-medium text-muted">{range}</div>}
              </div>
              <button className="min-w-0 flex-1 py-2 text-left" onClick={() => onOpen(row)}>
                {row.logged ? (
                  <span className="tabular text-xl font-bold">
                    {fmtKg(row.logged.weight)} <span className="text-muted">×</span> {row.logged.reps}
                    {row.logged.rir != null && (
                      <span className="ml-2 text-xs font-medium text-muted">RIR {row.logged.rir}</span>
                    )}
                  </span>
                ) : s?.suggestion ? (
                  <span>
                    <span className="tabular text-xl font-semibold text-ink/60">
                      {fmtKg(s.suggestion.weight)} × {s.suggestion.reps}
                    </span>
                    <span className="block text-[11px] text-muted">{reasonLabel(s.suggestion.reason)}</span>
                  </span>
                ) : (
                  <span className="text-muted">Toca para apuntar</span>
                )}
              </button>
              {row.logged ? (
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-2xl text-accent">
                  ✓
                </span>
              ) : (
                <button
                  aria-label="Guardar serie"
                  onClick={() => (s?.suggestion ? onQuickLog(row) : onOpen(row))}
                  className={`flex size-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold ${
                    isCurrent ? "bg-accent text-accent-ink" : "bg-surface-2 text-muted"
                  } active:brightness-90`}
                >
                  {s?.suggestion ? "✓" : "+"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button onClick={onAddExtra} className="w-full rounded-b-3xl py-3 text-sm font-semibold text-muted active:bg-surface-2">
        + Serie extra
      </button>
    </section>
  );
}
