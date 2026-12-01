"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { SyncStatus } from "@/components/SyncStatus";
import { cachedDisplayName, fetchRoutines, fetchSettings, finishSession, startSession, useActiveSession } from "@/lib/data";
import { greeting } from "@/lib/greeting";
import { quoteOfDay } from "@/lib/quotes";
import { useTraining } from "@/lib/useTraining";
import { weeksLabel } from "@/lib/training/calendar";
import { WEEKDAY_NAMES, WEEKDAY_SHORT, fmtDay, isoWeekday, localDateISO } from "@/lib/format";
import type { Routine } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const active = useActiveSession();
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState<number | null>(null);
  const [todayISO, setTodayISO] = useState<string | null>(null);
  // Saludo y frase: dependen de la hora del móvil, así que se calculan al montar.
  const [hello, setHello] = useState<{ text: string; quote: string } | null>(null);
  const training = useTraining();
  const streak = training?.stats;

  const load = () =>
    fetchRoutines()
      .then((r) => {
        setRoutines(r);
        setError(null);
      })
      .catch((e) => setError(`No se pudieron cargar las rutinas (${e.message}).`));

  useEffect(() => {
    setToday(isoWeekday());
    setTodayISO(localDateISO());
    const now = new Date();
    const quote = quoteOfDay(now);
    setHello({ text: greeting(now, cachedDisplayName()), quote });
    fetchSettings()
      .then((s) => setHello({ text: greeting(new Date(), s.display_name), quote }))
      .catch(() => {});
    void load();
  }, []);

  const todays = today ? (routines?.filter((r) => r.weekdays.includes(today)) ?? []) : [];
  // Un entreno de un día anterior que no se terminó: se ofrece cerrarlo, no continuarlo.
  const stale = Boolean(active && todayISO && active.performed_on < todayISO);
  const activeToday = active && !stale ? active : null;

  function start(r: Routine) {
    if (activeToday) {
      const ok = confirm(
        `Tienes un entreno en curso (${activeToday.routine_name}). ¿Lo das por terminado y empiezas ${r.name}? Las series ya apuntadas se conservan.`,
      );
      if (!ok) return;
    }
    if (active) finishSession(active);
    startSession(r);
    router.push("/entreno");
  }

  return (
    <>
      <PageHeader title={hello?.text ?? "Hola"} right={<SyncStatus />}>
        {today && <div className="text-sm text-muted">Hoy, {WEEKDAY_NAMES[today - 1]}</div>}
      </PageHeader>
      <div className="space-y-4 px-4">
        {hello && (
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-base font-medium leading-snug text-ink/90">
            <span className="mr-1 text-accent">“</span>
            {hello.quote}
            <span className="ml-0.5 text-accent">”</span>
          </p>
        )}
        {streak && streak.target > 0 && (
          <Link href="/historial" className="block px-1 text-sm text-muted">
            {streak.current > 0 ? (
              <>
                🔥{" "}
                <span className="font-semibold text-ink">
                  {weeksLabel(streak.current)} {streak.current === 1 ? "seguida" : "seguidas"}
                </span>
              </>
            ) : (
              <>Racha: 0 semanas</>
            )}
            <span> · esta semana {streak.thisWeek}/{streak.target}</span>
          </Link>
        )}
        {active && stale && (
          <Card className="border-drop/40 bg-drop/10">
            <div className="text-sm text-drop">Entreno sin terminar · {fmtDay(active.performed_on)}</div>
            <div className="mt-1 text-xl font-bold">{active.routine_name}</div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => finishSession(active)}>
                Darlo por terminado
              </Button>
              <Link href="/entreno" className="flex-1">
                <Button size="sm" variant="ghost" className="w-full">
                  Abrirlo
                </Button>
              </Link>
            </div>
          </Card>
        )}

        {activeToday && (
          <Link href="/entreno" className="block">
            <Card className="border-accent/40 bg-accent/10">
              <div className="text-sm text-accent">Entreno en curso</div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-2xl font-bold">{activeToday.routine_name}</span>
                <span className="rounded-2xl bg-accent px-4 py-3 font-semibold text-accent-ink">Continuar →</span>
              </div>
            </Card>
          </Link>
        )}

        {error && <ErrorBox message={error} onRetry={load} />}
        {!routines && !error && <Spinner />}

        {routines && routines.length === 0 && (
          <Card>
            <p className="font-semibold">Aún no tienes rutinas.</p>
            <p className="mt-1 text-sm text-muted">
              Ejecuta el seed en Supabase o crea una rutina en Ajustes → Rutinas.
            </p>
            <Link href="/ajustes/rutinas">
              <Button className="mt-3" size="sm">
                Ir a rutinas
              </Button>
            </Link>
          </Card>
        )}

        {routines && routines.length > 0 && !activeToday && (
          <>
            {todays.length > 0 ? (
              todays.map((r) => (
                <button key={r.id} onClick={() => start(r)} className="block w-full text-left">
                  <Card className="active:bg-surface-2">
                    <div className="text-sm text-muted">Hoy toca</div>
                    <div className="mt-1 text-3xl font-bold">{r.name}</div>
                    {r.description && <div className="text-muted">{r.description}</div>}
                    <div className="mt-4 flex h-16 items-center justify-center rounded-2xl bg-accent text-lg font-bold text-accent-ink">
                      Empezar
                    </div>
                  </Card>
                </button>
              ))
            ) : (
              <Card>
                <div className="text-2xl font-bold">Hoy descansas</div>
                <p className="mt-1 text-muted">Si quieres entrenar igualmente, elige el día abajo.</p>
              </Card>
            )}
          </>
        )}

        {routines && routines.length > 0 && (
          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">Elegir día</h2>
            <div className="grid grid-cols-2 gap-3">
              {routines.map((r) => (
                <button
                  key={r.id}
                  onClick={() => start(r)}
                  className="rounded-3xl border border-line bg-surface p-4 text-left active:bg-surface-2"
                >
                  <div className="text-lg font-bold">{r.name}</div>
                  <div className="mt-1 flex gap-1">
                    {WEEKDAY_SHORT.map((d, i) => (
                      <span
                        key={d}
                        className={`text-xs ${r.weekdays.includes(i + 1) ? "font-bold text-accent" : "text-line"}`}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <Link href="/peso" className="block">
          <Card className="flex items-center justify-between active:bg-surface-2">
            <div>
              <div className="font-semibold">Peso corporal</div>
              <div className="text-sm text-muted">Apunta el pesaje en ayunas</div>
            </div>
            <span className="text-2xl text-muted">›</span>
          </Card>
        </Link>
      </div>
    </>
  );
}
