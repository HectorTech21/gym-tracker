"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorBox, PageHeader, Spinner, Stepper, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_SETTINGS, fetchSettings } from "@/lib/data";
import { recentRate, weekStartOf, weeklyStats } from "@/lib/bodyweight/stats";
import { capFirst, fmtDay, fmtKg, fmtKg1, fmtSigned, localDateISO } from "@/lib/format";
import { num, type BodyWeight, type UserSettings } from "@/lib/types";

export default function WeightPage() {
  const [rows, setRows] = useState<BodyWeight[] | null>(null);
  const [settings, setSettings] = useState<Omit<UserSettings, "user_id">>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const [weight, setWeight] = useState(73);
  const [date, setDate] = useState("");
  const [fasted, setFasted] = useState(true);
  const [saving, setSaving] = useState(false);
  const [today, setToday] = useState("");

  const load = useCallback(async () => {
    const [res, s] = await Promise.all([
      supabase().from("body_weights").select("*").order("measured_on", { ascending: false }).limit(120),
      fetchSettings().catch(() => DEFAULT_SETTINGS),
    ]);
    if (res.error) {
      setError(`No se pudo cargar el peso (${res.error.message}).`);
      return;
    }
    const data = (res.data as Record<string, unknown>[]).map((r) => ({
      ...(r as unknown as BodyWeight),
      weight_kg: num(r.weight_kg),
    }));
    setError(null);
    setRows(data);
    setSettings(s);
    if (data[0]) setWeight(data[0].weight_kg);
  }, []);

  useEffect(() => {
    const t = localDateISO();
    setToday(t);
    setDate(t);
    void load();
  }, [load]);

  const weeks = useMemo(() => weeklyStats(rows ?? []), [rows]);
  const rate = useMemo(
    () =>
      today
        ? recentRate(rows ?? [], today, settings.bw_rate_min, settings.bw_rate_max)
        : ({ kind: "insufficient" } as const),
    [rows, today, settings],
  );
  const currentWeekStart = today ? weekStartOf(today) : "";
  const thisWeek = currentWeekStart ? weeks.find((w) => w.weekStart === currentWeekStart) : undefined;
  const lastWeek = currentWeekStart ? weeks.find((w) => w.weekStart < currentWeekStart) : undefined;
  const existingForDate = rows?.find((r) => r.measured_on === date);

  async function save() {
    setSaving(true);
    const { error } = await supabase()
      .from("body_weights")
      .upsert({ measured_on: date, weight_kg: weight, fasted }, { onConflict: "user_id,measured_on" });
    setSaving(false);
    if (error) return alert(`No se pudo guardar: ${error.message}`);
    await load();
  }

  async function remove(r: BodyWeight) {
    if (!confirm(`¿Borrar el pesaje del ${fmtDay(r.measured_on)}?`)) return;
    const { error } = await supabase().from("body_weights").delete().eq("id", r.id);
    if (error) return alert(`No se pudo borrar: ${error.message}`);
    await load();
  }

  const latest = rows?.[0]?.weight_kg;
  const toTarget = latest != null ? settings.bw_target_min - latest : null;

  return (
    <>
      <PageHeader title="Peso corporal" />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && !error && <Spinner />}
      {rows && today && (
        <div className="space-y-4 px-4">
          <Card className="space-y-4">
            <Stepper
              label="Peso en ayunas"
              value={weight}
              decimal
              suffix="kg"
              onChange={setWeight}
              onDec={() => setWeight((w) => Math.round((w - 0.1) * 10) / 10)}
              onInc={() => setWeight((w) => Math.round((w + 0.1) * 10) / 10)}
            />
            <div className="flex gap-3">
              <input
                type="date"
                className={`${inputClass} flex-1`}
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value || today)}
              />
              <button
                type="button"
                onClick={() => setFasted((f) => !f)}
                className={`h-12 rounded-2xl border px-4 text-sm font-semibold ${
                  fasted ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface-2 text-muted"
                }`}
              >
                {fasted ? "En ayunas" : "No en ayunas"}
              </button>
            </div>
            <Button variant="primary" size="lg" className="w-full" disabled={saving} onClick={save}>
              {existingForDate ? "Actualizar pesaje" : "Guardar pesaje"}
            </Button>
          </Card>

          {rate.kind === "slow" && (
            <div className="rounded-2xl border border-drop/40 bg-drop/10 p-4 text-drop">
              <div className="font-bold">Vas por debajo del ritmo</div>
              <p className="text-sm">
                Últimas 2 semanas: {fmtSigned(rate.ratePerWeek)} kg/semana (objetivo +{fmtKg(settings.bw_rate_min)} a +
                {fmtKg(settings.bw_rate_max)}). Plantéate subir unas 150–250 kcal al día.
              </p>
            </div>
          )}
          {rate.kind === "fast" && (
            <div className="rounded-2xl border border-warmup/40 bg-warmup/10 p-4 text-warmup">
              <div className="font-bold">Subiendo más rápido de lo previsto</div>
              <p className="text-sm">
                Últimas 2 semanas: {fmtSigned(rate.ratePerWeek)} kg/semana (máximo +{fmtKg(settings.bw_rate_max)}).
              </p>
            </div>
          )}
          {rate.kind === "ok" && (
            <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4 text-accent">
              <div className="font-bold">Buen ritmo</div>
              <p className="text-sm">Últimas 2 semanas: {fmtSigned(rate.ratePerWeek)} kg/semana.</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Card>
              <div className="text-xs text-muted">Media esta semana</div>
              <div className="tabular text-2xl font-bold">{thisWeek ? `${fmtKg1(thisWeek.avg)} kg` : "—"}</div>
              <div className="text-xs text-muted">
                {thisWeek ? `${thisWeek.count} pesaje${thisWeek.count === 1 ? "" : "s"}` : "Sin pesajes"}
                {thisWeek && lastWeek && ` · ${fmtSigned(thisWeek.avg - lastWeek.avg)} kg`}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-muted">Objetivo</div>
              <div className="tabular text-2xl font-bold">
                {fmtKg(settings.bw_target_min)}–{fmtKg(settings.bw_target_max)}
              </div>
              <div className="text-xs text-muted">
                {toTarget != null && toTarget > 0 ? `Faltan ${fmtKg1(toTarget)} kg` : "¡En rango!"}
              </div>
            </Card>
          </div>

          {rate.kind === "insufficient" && rows.length > 0 && (
            <p className="text-sm text-muted">
              El aviso de ritmo necesita pesajes en la última semana completa y en la de dos semanas antes.
            </p>
          )}

          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">Medias semanales</h2>
            <Card className="p-0">
              {weeks.length === 0 && <p className="p-4 text-muted">Sin datos todavía.</p>}
              <ul className="divide-y divide-line">
                {weeks.slice(0, 12).map((w) => (
                  <li key={w.weekStart} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <div className="text-sm">Semana del {fmtDay(w.weekStart)}</div>
                      <div className="text-xs text-muted">
                        {w.count} pesaje{w.count === 1 ? "" : "s"}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tabular font-bold">{fmtKg1(w.avg)} kg</div>
                      {w.delta != null && (
                        <div
                          className={`tabular text-xs ${
                            w.delta >= settings.bw_rate_min ? "text-accent" : w.delta < 0 ? "text-danger" : "text-drop"
                          }`}
                        >
                          {fmtSigned(w.delta)} kg
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted">Pesajes</h2>
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {rows.slice(0, 30).map((r) => (
                  <li key={r.id} className="flex items-center justify-between px-4 py-3">
                    <div className="text-sm">
                      {capFirst(fmtDay(r.measured_on))}
                      {!r.fasted && <span className="ml-2 text-xs text-muted">(no en ayunas)</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tabular font-semibold">{fmtKg(r.weight_kg)} kg</span>
                      <button onClick={() => remove(r)} className="px-2 text-muted" aria-label="Borrar pesaje">
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </div>
      )}
    </>
  );
}
