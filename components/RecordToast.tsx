"use client";

/**
 * Aviso de récord: 🔥 + confeti breve. No bloquea la pantalla (pointer-events: none),
 * no suena y desaparece solo. Con "Reducir movimiento" activado, sin confeti.
 */
import { useEffect, useMemo } from "react";
import { fmtKg } from "@/lib/format";
import type { RecordHit } from "@/lib/training/records";

export interface RecordToastData {
  key: string;
  exercise: string;
  hit: RecordHit;
  perSide: boolean;
}

const COLORS = ["#4ade80", "#f59e0b", "#60a5fa", "#f87171", "#f2f4f7", "#facc15"];
const VISIBLE_MS = 2800;

export function RecordToast({ data, onDone }: { data: RecordToastData | null; onDone: () => void }) {
  useEffect(() => {
    if (!data) return;
    const id = setTimeout(onDone, VISIBLE_MS);
    return () => clearTimeout(id);
  }, [data, onDone]);

  // Partículas: posición, giro, color y retardo (distintos en cada récord).
  const pieces = useMemo(
    () =>
      data
        ? Array.from({ length: 28 }, (_, i) => ({
            left: 8 + ((i * 37) % 84),
            dx: ((i * 53) % 120) - 60,
            rot: ((i * 97) % 720) - 360,
            delay: (i % 7) * 40,
            color: COLORS[i % COLORS.length],
            w: 6 + (i % 3) * 2,
          }))
        : [],
    [data],
  );

  if (!data) return null;
  const { hit } = data;
  const unit = data.perSide ? "kg/lado" : "kg";
  const lines: string[] = [];
  if (hit.kinds.includes("weight")) lines.push(`Más peso que nunca: ${fmtKg(hit.weight)} ${unit} × ${hit.reps}`);
  if (hit.kinds.includes("e1rm") && hit.e1rm !== null) lines.push(`Mejor 1RM estimado: ${fmtKg(hit.e1rm)} ${unit}`);

  return (
    <div key={data.key} className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-live="polite">
      <div className="confetti" aria-hidden>
        {pieces.map((p, i) => (
          <span
            key={i}
            style={
              {
                left: `${p.left}%`,
                width: p.w,
                height: p.w * 1.6,
                background: p.color,
                animationDelay: `${p.delay}ms`,
                "--dx": `${p.dx}px`,
                "--rot": `${p.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="absolute inset-x-0 flex justify-center px-4" style={{ top: "calc(var(--safe-top) + 12px)" }}>
        <div className="animate-record max-w-sm rounded-3xl border border-drop/50 bg-surface-2 px-5 py-3 text-center shadow-2xl">
          <div className="text-2xl font-black">🔥 ¡Récord!</div>
          <div className="text-sm font-semibold">{data.exercise}</div>
          {lines.map((l) => (
            <div key={l} className="tabular text-sm text-drop">
              {l}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
