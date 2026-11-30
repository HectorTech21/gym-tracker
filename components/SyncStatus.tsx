"use client";

import { useOutbox } from "@/lib/outbox";

/** Indicador pequeño de escrituras pendientes de sincronizar. */
export function SyncStatus() {
  const { pending, failed } = useOutbox();
  if (pending.length === 0 && failed.length === 0) return null;
  if (failed.length > 0) {
    return (
      <span className="rounded-full bg-danger/15 px-3 py-1 text-xs font-semibold text-danger">
        {failed.length} sin guardar
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-drop/15 px-3 py-1 text-xs font-semibold text-drop">
      <span className="size-2 animate-pulse rounded-full bg-drop" />
      {pending.length} pendiente{pending.length === 1 ? "" : "s"}
    </span>
  );
}
