"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button, inputClass } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(
        error.message.includes("Invalid login credentials")
          ? "Email o contraseña incorrectos."
          : `No se pudo iniciar sesión: ${error.message}`,
      );
      setLoading(false);
      return;
    }
    // Recarga completa para que el proxy vea la cookie de sesión.
    window.location.replace("/");
  }

  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <div className="mb-10 text-center">
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl bg-accent text-3xl font-black text-accent-ink">
          G
        </div>
        <h1 className="text-3xl font-bold">Gym</h1>
        <p className="mt-1 text-muted">Inicia sesión para continuar</p>
      </div>
      <form onSubmit={onSubmit} className="space-y-3">
        <input
          className={inputClass}
          type="email"
          autoComplete="username"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className={inputClass}
          type="password"
          autoComplete="current-password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
          {loading ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </main>
  );
}
