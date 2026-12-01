import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";

/**
 * Piezas comunes de las rutas /api/presupuestos/**.
 *
 * Presupuestos es solo de administradores (lectura y escritura): los empleados
 * no tienen acceso al módulo. Si más adelante backend define un permiso propio
 * de presupuestos en permisos.ts, se cambia acá y en ningún otro lado.
 */

export type SesionAdmin = Session;

type Guarda = { ok: true; session: SesionAdmin } | { ok: false; respuesta: NextResponse };

export function errorJson(mensaje: string, status: number) {
  return NextResponse.json({ error: mensaje }, { status });
}

/**
 * Exige sesión de administrador. Para escrituras (`escritura: true`) además
 * exige que el pedido venga del mismo origen: impide que otra web dispare
 * cambios con la cookie de sesión del navegador.
 */
export async function exigirAdmin(req: Request, opciones: { escritura?: boolean } = {}): Promise<Guarda> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, respuesta: errorJson("No autorizado", 401) };
  if (session.user.role !== "ADMIN") return { ok: false, respuesta: errorJson("No autorizado", 403) };

  if (opciones.escritura && req.headers.get("origin") !== new URL(req.url).origin) {
    return { ok: false, respuesta: errorJson("Origen no autorizado", 403) };
  }
  return { ok: true, session: session as SesionAdmin };
}

/** Los ids son cuid: se rechaza cualquier cosa rara antes de ir a la base. */
export function idValido(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

/** Lee el body como objeto JSON. null si no es un objeto válido. */
export async function leerObjeto(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body !== null && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Error de Prisma "registro no encontrado" (update/delete sobre un id que no está). */
export function esNoEncontrado(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2025";
}
