"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Card, Field, PageHeader, Spinner, Stepper, inputClass } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_SETTINGS, fetchSettings, rememberDisplayName } from "@/lib/data";
import { SyncCard } from "@/components/SyncCard";
import { useOutbox } from "@/lib/outbox";
import { fmtDuration, parseDecimal } from "@/lib/format";
import type { UserSettings } from "@/lib/types";

type Settings = Omit<UserSettings, "user_id">;

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const outbox = useOutbox();

  useEffect(() => {
    fetchSettings()
      .then(setS)
      .catch(() => setS(DEFAULT_SETTINGS));
  }, []);

  const patch = (p: Partial<Settings>) => {
    setSaved(false);
    setS((prev) => ({ ...prev!, ...p }));
  };

  async function save() {
    if (!s) return;
    const { error } = await supabase()
      .from("user_settings")
      .upsert({ ...s, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) return alert(`No se pudo guardar: ${error.message}`);
    rememberDisplayName(s.display_name);
    setSaved(true);
  }

  async function logout() {
    if (outbox.pending.length > 0 && !confirm("Hay series sin sincronizar. Si cierras sesión podrían perderse. ¿Seguir?")) {
      return;
    }
    await supabase().auth.signOut();
    window.location.replace("/login");
  }

  const num = (v: string, fallback: number) => parseDecimal(v) ?? fallback;

  return (
    <>
      <PageHeader title="Ajustes" />
      <div className="space-y-4 px-4">
        <div className="grid grid-cols-2 gap-3">
          <Link href="/ajustes/rutinas">
            <Card className="active:bg-surface-2">
              <div className="text-lg font-bold">Rutinas</div>
              <div className="text-sm text-muted">Días y orden</div>
            </Card>
          </Link>
          <Link href="/ajustes/ejercicios">
            <Card className="active:bg-surface-2">
              <div className="text-lg font-bold">Ejercicios</div>
              <div className="text-sm text-muted">Rangos e incrementos</div>
            </Card>
          </Link>
        </div>

        {!s ? (
          <Spinner />
        ) : (
          <Card className="space-y-4">
            <Field label="Tu nombre (para el saludo de Inicio)">
              <input
                className={inputClass}
                autoComplete="given-name"
                maxLength={40}
                defaultValue={s.display_name ?? ""}
                placeholder="Opcional"
                onBlur={(e) => patch({ display_name: e.target.value.trim() || null })}
              />
            </Field>

            <h2 className="pt-2 font-bold">Descansos por defecto</h2>
            <Stepper
              label="Básicos"
              value={s.rest_compound_s}
              suffix={`s · ${fmtDuration(s.rest_compound_s)}`}
              onChange={(n) => patch({ rest_compound_s: n })}
              onDec={() => patch({ rest_compound_s: Math.max(0, s.rest_compound_s - 15) })}
              onInc={() => patch({ rest_compound_s: s.rest_compound_s + 15 })}
            />
            <Stepper
              label="Aislamiento"
              value={s.rest_isolation_s}
              suffix={`s · ${fmtDuration(s.rest_isolation_s)}`}
              onChange={(n) => patch({ rest_isolation_s: n })}
              onDec={() => patch({ rest_isolation_s: Math.max(0, s.rest_isolation_s - 15) })}
              onInc={() => patch({ rest_isolation_s: s.rest_isolation_s + 15 })}
            />
            <p className="text-xs text-muted">Cada ejercicio puede tener su propio descanso en Ejercicios.</p>

            <h2 className="pt-2 font-bold">Peso corporal</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Objetivo mín. (kg)">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  defaultValue={s.bw_target_min}
                  onBlur={(e) => patch({ bw_target_min: num(e.target.value, s.bw_target_min) })}
                />
              </Field>
              <Field label="Objetivo máx. (kg)">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  defaultValue={s.bw_target_max}
                  onBlur={(e) => patch({ bw_target_max: num(e.target.value, s.bw_target_max) })}
                />
              </Field>
              <Field label="Ritmo mín. (kg/sem)">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  defaultValue={s.bw_rate_min}
                  onBlur={(e) => patch({ bw_rate_min: num(e.target.value, s.bw_rate_min) })}
                />
              </Field>
              <Field label="Ritmo máx. (kg/sem)">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  defaultValue={s.bw_rate_max}
                  onBlur={(e) => patch({ bw_rate_max: num(e.target.value, s.bw_rate_max) })}
                />
              </Field>
            </div>
            <Button variant="primary" className="w-full" onClick={save}>
              {saved ? "Guardado ✓" : "Guardar ajustes"}
            </Button>
          </Card>
        )}

        <SyncCard />

        <Button variant="danger" className="w-full" onClick={logout}>
          Cerrar sesión
        </Button>
      </div>
    </>
  );
}
