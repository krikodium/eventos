import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

/**
 * Error de regla de negocio con mensaje apto para el cliente. Se puede lanzar
 * desde adentro de una transacción para abortarla con un 4xx legible.
 */
export class ErrorNegocio extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "ErrorNegocio";
  }
}

/**
 * Respuesta para un error de un handler: los ErrorNegocio salen con su
 * mensaje; todo lo demás se loguea y sale con un mensaje genérico (nunca el
 * `err.message` interno, que puede filtrar SQL, nombres de columnas o datos).
 */
export function respuestaError(err: unknown, contexto: string, mensajeGenerico: string) {
  if (err instanceof ErrorNegocio) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") {
      return NextResponse.json({ error: "Registro no encontrado" }, { status: 404 });
    }
    if (err.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un registro igual (se cargó en paralelo)" }, { status: 409 });
    }
    if (err.code === "P2003") {
      return NextResponse.json({ error: "El registro está referenciado por otro y no se puede modificar así" }, { status: 409 });
    }
  }
  console.error(`${contexto}:`, err);
  return NextResponse.json({ error: mensajeGenerico }, { status: 500 });
}

/** Body JSON como objeto plano; cualquier otra cosa es un 400. */
export async function leerBodyObjeto(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ErrorNegocio(400, "El cuerpo de la solicitud tiene que ser un objeto JSON");
  }
  return body as Record<string, unknown>;
}

/** Rechaza campos que el endpoint no permite tocar (eventoId, ids, etc.). */
export function soloCampos(body: Record<string, unknown>, permitidos: readonly string[]) {
  for (const k of Object.keys(body)) {
    if (!permitidos.includes(k)) throw new ErrorNegocio(400, `Campo no editable: ${k}`);
  }
}
