"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { SessionSummary } from "@/components/SessionSummary";
import { fetchSessionSummary, readSummary, saveSummary } from "@/lib/data";
import type { SessionSummaryData } from "@/lib/training/summary";

export default function SummaryPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SessionSummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // 1) El resumen guardado en el móvil al terminar (funciona sin red).
    const local = readSummary(id);
    if (local) {
      setData(local);
      return;
    }
    // 2) Si no hay, se calcula con los datos del servidor y se guarda.
    try {
      const s = await fetchSessionSummary(id);
      saveSummary(s);
      setError(null);
      setData(s);
    } catch (e) {
      setError(`No se pudo calcular el resumen (${(e as Error).message}).`);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Resumen"
        back={
          <Link href={`/historial/${id}`} className="mb-1 inline-block text-sm text-accent">
            ‹ Sesión
          </Link>
        }
      />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Spinner />}
      {data && (
        <div className="space-y-4 px-4">
          <SessionSummary data={data} />
          <div className="grid grid-cols-2 gap-3">
            <Link href={`/historial/${id}`}>
              <Button className="w-full">Ver series</Button>
            </Link>
            <Link href="/">
              <Button variant="primary" className="w-full">
                Inicio
              </Button>
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
