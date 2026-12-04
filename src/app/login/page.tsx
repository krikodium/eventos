"use client";

import { Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordField } from "@/components/auth/password-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Solo rutas del mismo origen. Se resuelve con el parser de URL del navegador,
 * que es el que después interpreta la ruta: así "/\evil.com" o "/%09/evil.com"
 * (tab que el parser descarta) no se escapan como "//evil.com".
 */
function rutaInterna(pedida: string): string {
  if (typeof window === "undefined") return "/";
  try {
    const url = new URL(pedida, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedCallback = searchParams.get("callbackUrl") || "/";
  const callbackUrl = rutaInterna(requestedCallback);
  const activado = searchParams.get("activado") === "1";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
        callbackUrl,
      });
      if (result?.error || !result?.ok) {
        setError("El email o la contraseña no son correctos.");
        return;
      }
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("No pudimos iniciar sesión. Probá de nuevo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Iniciar sesión"
      description="Ingresá con el email y la contraseña asociados a tu cuenta."
    >
      {activado && (
        <Alert tone="success" className="mb-5">
          Acceso activado. Ya podés ingresar con tu contraseña personal.
        </Alert>
      )}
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
        <PasswordField id="password" label="Contraseña" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" loading={loading} className="w-full">
          {loading ? "Iniciando sesión..." : "Iniciar sesión"}
        </Button>
      </form>
      <div className="mt-7 border-t border-neutral-100 pt-6 text-center">
        <p className="text-xs leading-relaxed text-neutral-500">¿Tenés una clave temporal o necesitás recuperar el acceso?</p>
        <Button variant="ghost" href="/activar">Activar con clave temporal</Button>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<div className="min-h-screen bg-neutral-50" />}><LoginForm /></Suspense>;
}
