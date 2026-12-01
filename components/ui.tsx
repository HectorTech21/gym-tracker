"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { fmtKg, parseDecimal } from "@/lib/format";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink active:brightness-90",
  secondary: "bg-surface-2 text-ink border border-line active:bg-line",
  ghost: "text-muted active:bg-surface-2",
  danger: "bg-danger/15 text-danger border border-danger/30 active:bg-danger/25",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "h-10 px-3 text-sm", md: "h-12 px-4 text-base", lg: "h-16 px-5 text-lg" };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition disabled:opacity-40 ${sizes[size]} ${variants[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-line bg-surface p-4 ${className}`}>{children}</div>;
}

export function PageHeader({
  title,
  right,
  back,
  children,
}: {
  title: string;
  right?: ReactNode;
  back?: ReactNode;
  /** Contenido extra fijo bajo el título (p. ej. la barra de progreso del entreno). */
  children?: ReactNode;
}) {
  return (
    // Fondo opaco y sin backdrop-blur: en iOS (WebKit) el texto dentro de un elemento
    // sticky con backdrop-filter se ve borroso. El fondo cubre también la zona de la isla.
    <header className="pt-safe sticky top-0 z-20 bg-bg px-4 pb-3">
      {back}
      <div className="flex items-center justify-between gap-3">
        <h1 className="truncate text-2xl font-bold">{title}</h1>
        {right}
      </div>
      {children}
    </header>
  );
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-muted">
      <span className="size-5 animate-spin rounded-full border-2 border-line border-t-accent" />
      {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="m-4 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-danger">
      <p>{message}</p>
      {onRetry && (
        <Button className="mt-3" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

/** Hoja inferior modal. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button aria-label="Cerrar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="animate-sheet relative max-h-[92dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pt-3"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" />
        {title && <div className="mb-3 text-lg font-bold">{title}</div>}
        {children}
      </div>
    </div>
  );
}

/** Control numérico grande con −/+. Tocar el número permite escribirlo. */
export function Stepper({
  label,
  value,
  onChange,
  onDec,
  onInc,
  suffix,
  decimal = false,
  min = 0,
  autoEdit = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  onDec: () => void;
  onInc: () => void;
  suffix?: string;
  decimal?: boolean;
  min?: number;
  /** Abrir directamente el teclado (cuando no hay valor de partida). */
  autoEdit?: boolean;
}) {
  const [editing, setEditing] = useState(autoEdit);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const commit = () => {
    const n = parseDecimal(text);
    if (n !== null && n >= min) onChange(decimal ? Math.round(n * 100) / 100 : Math.round(n));
    setEditing(false);
  };

  return (
    <div>
      <div className="mb-1 text-sm text-muted">{label}</div>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          aria-label={`Restar ${label}`}
          onClick={() => {
            if (editing) commit();
            onDec();
          }}
          className="h-16 w-20 shrink-0 rounded-2xl bg-surface-2 text-3xl font-bold active:bg-line"
        >
          −
        </button>
        {editing ? (
          <input
            ref={inputRef}
            inputMode={decimal ? "decimal" : "numeric"}
            className="tabular h-16 min-w-0 flex-1 rounded-2xl border border-accent bg-bg text-center text-3xl font-bold outline-none"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && commit()}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setText(decimal ? fmtKg(value) : String(value));
              setEditing(true);
            }}
            className="tabular flex h-16 min-w-0 flex-1 items-baseline justify-center gap-1 rounded-2xl bg-bg text-3xl font-bold"
          >
            <span className="self-center">{decimal ? fmtKg(value) : value}</span>
            {suffix && <span className="self-center text-base font-medium text-muted">{suffix}</span>}
          </button>
        )}
        <button
          type="button"
          aria-label={`Sumar ${label}`}
          onClick={() => {
            if (editing) commit();
            onInc();
          }}
          className="h-16 w-20 shrink-0 rounded-2xl bg-surface-2 text-3xl font-bold active:bg-line"
        >
          +
        </button>
      </div>
    </div>
  );
}

export function Chips<T extends string | number | null>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; className?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            className={`h-12 flex-1 rounded-2xl border text-sm font-semibold ${
              active ? (o.className ?? "border-accent bg-accent/15 text-accent") : "border-line bg-surface-2 text-muted"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-12 w-full rounded-2xl border border-line bg-bg px-4 text-ink outline-none focus:border-accent";
