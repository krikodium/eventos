"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordField } from "@/components/auth/password-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function ActivarPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [claveTemporal, setClaveTemporal] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmacion, setPasswordConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== passwordConfirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/acceso-inicial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, claveTemporal, password, passwordConfirmacion }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "No se pudo activar el acceso.");
      router.push("/login?activado=1");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo activar el acceso.");
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Activá tu cuenta"
      description="Ingresá los datos que te entregó el administrador y elegí tu contraseña definitiva."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="email" className="field-label">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            inputMode="email"
            placeholder="tu@email.com"
          />
        </div>
        <div>
          <label htmlFor="clave-temporal" className="field-label">Clave temporal</label>
          <input
            id="clave-temporal"
            type="text"
            value={claveTemporal}
            onChange={(event) => setClaveTemporal(event.target.value.toUpperCase())}
            required
            autoComplete="one-time-code"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
          />
        </div>
        <p className="text-sm text-neutral-600">
          Tu nueva contraseña debe tener 12 caracteres o más, con mayúscula, minúscula y número.
        </p>
        <PasswordField id="password" label="Nueva contraseña" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
        <PasswordField id="password-confirmacion" label="Repetir contraseña" value={passwordConfirmacion} onChange={(event) => setPasswordConfirmacion(event.target.value)} autoComplete="new-password" />
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" loading={loading} className="w-full">
          {loading ? "Activando acceso..." : "Definir contraseña y activar"}
        </Button>
        <Button variant="ghost" href="/login" className="w-full">Volver a iniciar sesión</Button>
      </form>
    </AuthShell>
  );
}
