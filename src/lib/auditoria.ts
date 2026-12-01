import type { Prisma } from "@prisma/client";

export type EntidadAuditada = "INGRESO" | "CAJA_CHICA" | "DIA_UTILERO" | "UTILERO_EVENTO" | "EVENTO" | "USUARIO" | "AGENDA_TAREA";
export type AccionAuditada = "CREAR" | "EDITAR" | "ELIMINAR";

/** Guarda el historial dentro de la misma transacción que el cambio. */
export async function registrarAuditoria(
  tx: Prisma.TransactionClient,
  datos: {
    entidad: EntidadAuditada;
    entidadId: string;
    eventoId: string | null;
    usuarioId: string;
    accion: AccionAuditada;
    detalle: unknown;
  },
) {
  await tx.registroAuditoria.create({
    data: { ...datos, detalle: JSON.stringify(datos.detalle) },
  });
}
