"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { describeOp, discardFailed, discardPending, flush, retryFailed, sessionIdOf, useOutbox } from "@/lib/outbox";

/** Estado de la cola de sincronización, con detalle de errores y acciones manuales. */
export function SyncCard() {
  const { pending, failed, syncing } = useOutbox();
  const [showDetail, setShowDetail] = useState(false);

  function onDiscardPending() {
    const n = pending.length;
    const ok = confirm(
      `Se descartarán ${n} cambio${n === 1 ? "" : "s"} que aún no se ${n === 1 ? "ha" : "han"} subido a Supabase. ` +
        "No se puede deshacer: esas series o entrenos no se guardarán. ¿Descartar?",
    );
    if (ok) discardPending();
  }

  function onDiscardFailed() {
    const n = failed.length;
    const ok = confirm(
      `Se descartarán ${n} cambio${n === 1 ? "" : "s"} rechazado${n === 1 ? "" : "s"} por el servidor. No se puede deshacer. ¿Descartar?`,
    );
    if (ok) discardFailed();
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Sincronización</h2>
        {syncing && <span className="text-xs text-muted">Sincronizando…</span>}
      </div>

      {pending.length === 0 && failed.length === 0 && <p className="text-sm text-muted">Todo sincronizado.</p>}

      {pending.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm">
            <span className="font-semibold text-drop">{pending.length} pendiente{pending.length === 1 ? "" : "s"}</span>{" "}
            <span className="text-muted">de subir. Se reintentan solos cuando hay conexión.</span>
          </p>
          {pending[0]?.lastError && (
            <p className="rounded-xl bg-bg p-2 text-xs text-muted">Último intento: {pending[0].lastError}</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" disabled={syncing} onClick={() => flush()}>
              Sincronizar ahora
            </Button>
            <Button size="sm" variant="danger" className="flex-1" onClick={onDiscardPending}>
              Descartar pendientes
            </Button>
          </div>
        </div>
      )}

      {failed.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-danger/10 p-3 text-sm">
          <p className="font-semibold text-danger">
            {failed.length} cambio{failed.length === 1 ? "" : "s"} rechazado{failed.length === 1 ? "" : "s"} por el servidor
          </p>
          <p className="text-xs text-muted">
            No se reintentan solos porque el error no es de conexión. Las series rechazadas porque faltaba su entreno
            (23503) vuelven solas en cuanto ese entreno se sube; también puedes pulsar &quot;Reintentar rechazados&quot;.
          </p>
          <ul className="space-y-2">
            {failed.map((f) => (
              <li key={f.op.opId} className="rounded-xl bg-bg p-2">
                <div className="font-semibold">{describeOp(f.op)}</div>
                {sessionIdOf(f.op) && (
                  <div className="break-all font-mono text-[11px] text-muted">session_id: {sessionIdOf(f.op)}</div>
                )}
                <div className="break-words text-xs text-danger">{f.error}</div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" className="flex-1" disabled={syncing} onClick={() => retryFailed()}>
              Reintentar rechazados
            </Button>
            <Button size="sm" variant="danger" className="flex-1" onClick={onDiscardFailed}>
              Descartar rechazados
            </Button>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div>
          <button className="text-xs font-semibold text-accent" onClick={() => setShowDetail((v) => !v)}>
            {showDetail ? "Ocultar detalle" : "Ver detalle de pendientes"}
          </button>
          {showDetail && (
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {pending.map((op) => (
                <li key={op.opId}>
                  {describeOp(op)}
                  {sessionIdOf(op) && <span className="font-mono"> · {sessionIdOf(op)!.slice(0, 8)}</span>}
                  {op.attempts ? ` · ${op.attempts} intento${op.attempts === 1 ? "" : "s"}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
