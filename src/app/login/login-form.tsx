"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { Alert } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { password } });
      window.location.href = next;
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="label">Contraseña</span>
        <input
          type="password"
          className="input"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
        />
      </label>
      {error && <Alert kind="error">{error}</Alert>}
      <button className="btn-primary w-full" disabled={busy || !password}>
        {busy ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
