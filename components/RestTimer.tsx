"use client";

/**
 * Temporizador de descanso global.
 * Guarda la hora de fin (no una cuenta atrás), así sobrevive a bloquear la pantalla
 * o cambiar de pestaña. Al terminar: vibración (si el navegador la soporta; Safari
 * en iPhone no), pitido y destello en pantalla.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fmtDuration } from "@/lib/format";

interface TimerState {
  endAt: number;
  total: number;
  label: string;
}

interface Ctx {
  start: (seconds: number, label?: string) => void;
  stop: () => void;
}

const TimerCtx = createContext<Ctx>({ start: () => {}, stop: () => {} });
export const useRestTimer = () => useContext(TimerCtx);

const KEY = "gt.timer.v1";

let audioCtx: AudioContext | null = null;

/** iOS solo permite audio si el contexto se crea/reanuda dentro de un gesto del usuario. */
function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audioCtx ??= new AC();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch {
    /* sin audio */
  }
}

function beep() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  [0, 0.35, 0.7].forEach((offset) => {
    const osc = audioCtx!.createOscillator();
    const gain = audioCtx!.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t0 + offset);
    gain.gain.exponentialRampToValueAtTime(0.4, t0 + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.25);
    osc.connect(gain).connect(audioCtx!.destination);
    osc.start(t0 + offset);
    osc.stop(t0 + offset + 0.3);
  });
}

function readStored(): TimerState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TimerState) : null;
  } catch {
    return null;
  }
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [now, setNow] = useState(0); // se actualiza en el intervalo (Date.now() no puede leerse al prerenderizar)
  const [done, setDone] = useState(false);
  const firedFor = useRef<number | null>(null);

  useEffect(() => {
    // Restaurar tras recargar la app (solo si no hace mucho que terminó).
    const stored = readStored();
    if (stored && stored.endAt > Date.now() - 60_000) {
      setTimer(stored);
      if (stored.endAt <= Date.now()) firedFor.current = stored.endAt;
    }
  }, []);

  const persist = (t: TimerState | null) => {
    try {
      if (t) localStorage.setItem(KEY, JSON.stringify(t));
      else localStorage.removeItem(KEY);
    } catch {
      /* ignorar */
    }
  };

  const start = useCallback((seconds: number, label = "Descanso") => {
    primeAudio();
    const t = { endAt: Date.now() + seconds * 1000, total: seconds, label };
    firedFor.current = null;
    setDone(false);
    setTimer(t);
    persist(t);
  }, []);

  const stop = useCallback(() => {
    setTimer(null);
    setDone(false);
    persist(null);
  }, []);

  const adjust = (delta: number) => {
    primeAudio();
    setTimer((t) => {
      if (!t) return t;
      const next = { ...t, endAt: Math.max(Date.now(), t.endAt + delta * 1000), total: Math.max(1, t.total + delta) };
      persist(next);
      return next;
    });
  };

  useEffect(() => {
    if (!timer) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [timer]);

  const remaining = timer && now ? (timer.endAt - now) / 1000 : timer ? timer.total : 0;

  useEffect(() => {
    if (!timer || remaining > 0 || firedFor.current === timer.endAt) return;
    firedFor.current = timer.endAt;
    setDone(true);
    try {
      navigator.vibrate?.([400, 150, 400, 150, 400]);
    } catch {
      /* no soportado */
    }
    beep();
  }, [timer, remaining]);

  // Cerrar solo el aviso de "terminado" pasado un rato.
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(stop, 20_000);
    return () => clearTimeout(id);
  }, [done, stop]);

  return (
    <TimerCtx.Provider value={{ start, stop }}>
      {children}
      {timer && (
        <div
          className="fixed inset-x-0 z-40 px-3"
          style={{ bottom: "calc(var(--tabbar-h) + var(--safe-bottom) + 8px)" }}
        >
          <div
            className={`mx-auto flex max-w-lg items-center gap-2 overflow-hidden rounded-2xl border border-line bg-surface-2 p-2 shadow-2xl ${
              done ? "animate-flash border-accent" : ""
            }`}
          >
            <button
              onClick={() => adjust(-15)}
              className="h-12 w-14 rounded-xl bg-bg text-sm font-semibold active:bg-line"
              aria-label="Restar 15 segundos"
            >
              −15
            </button>
            <div className="relative min-w-0 flex-1 text-center">
              <div className="truncate px-1 text-xs text-muted">{done ? "¡Descanso terminado!" : timer.label}</div>
              <div className={`tabular text-3xl font-bold ${done ? "text-accent" : ""}`}>
                {done ? "0:00" : fmtDuration(remaining)}
              </div>
              {!done && (
                <div className="absolute inset-x-2 -bottom-1 h-1 overflow-hidden rounded bg-bg">
                  <div
                    className="h-full bg-accent transition-[width] duration-200"
                    style={{ width: `${Math.max(0, Math.min(100, (remaining / timer.total) * 100))}%` }}
                  />
                </div>
              )}
            </div>
            <button
              onClick={() => adjust(15)}
              className="h-12 w-14 rounded-xl bg-bg text-sm font-semibold active:bg-line"
              aria-label="Sumar 15 segundos"
            >
              +15
            </button>
            <button
              onClick={stop}
              className="h-12 w-12 rounded-xl bg-bg text-xl active:bg-line"
              aria-label="Cerrar temporizador"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </TimerCtx.Provider>
  );
}
