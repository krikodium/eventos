import type { Prisma } from "@prisma/client";

/**
 * Rastro de cambios de presupuestos (tabla PresupuestoAuditoria).
 *
 * Se escribe con el mismo `tx` que hizo el cambio: si la escritura principal
 * falla, no queda una auditoría huérfana, y si la auditoría falla, el cambio se
 * revierte. `detalle` guarda JSON con el antes/después o el resumen.
 */

export type AccionPresupuesto =
  | "presupuesto.creado"
  | "presupuesto.editado"
  | "presupuesto.eliminado"
  | "presupuesto.convertido"
  | "presupuesto.evento_creado"
  | "sector.creado"
  | "sector.editado"
  | "sector.eliminado"
  | "linea.creada"
  | "linea.editada"
  | "linea.eliminada";

export async function registrarAuditoria(
  tx: Prisma.TransactionClient,
  entrada: {
    presupuestoId: string;
    usuarioId: string;
    accion: AccionPresupuesto;
    detalle: unknown;
  }
): Promise<void> {
  await tx.presupuestoAuditoria.create({
    data: {
      presupuestoId: entrada.presupuestoId,
      usuarioId: entrada.usuarioId,
      accion: entrada.accion,
      detalle: JSON.stringify(entrada.detalle ?? null),
    },
  });
}
