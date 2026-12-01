import type { Prisma } from "@prisma/client";

/**
 * Auditoría de cambios de plata, usuarios y agenda (tabla RegistroAuditoria).
 *
 * Siempre se llama con el cliente de la transacción (`tx`) que hace el
 * cambio: si la escritura falla, no queda la fila de auditoría, y viceversa.
 * Las bajas de pagos a proveedores también quedan en PagoProveedorAuditoria.
 */
export type EntidadAuditada =
  | "INGRESO"
  | "CAJA_CHICA"
  | "DIA_UTILERO"
  | "UTILERO_EVENTO"
  | "EVENTO"
  | "USUARIO"
  | "AGENDA_TAREA"
  | "PAGO_PROVEEDOR";

export type AccionAuditada = "CREAR" | "EDITAR" | "ELIMINAR";

export async function registrarAuditoria(
  tx: Prisma.TransactionClient,
  datos: {
    entidad: EntidadAuditada;
    entidadId: string;
    eventoId: string | null;
    usuarioId: string;
    accion: AccionAuditada;
    detalle: unknown;
  }
) {
  await tx.registroAuditoria.create({
    data: {
      entidad: datos.entidad,
      entidadId: datos.entidadId,
      eventoId: datos.eventoId,
      usuarioId: datos.usuarioId,
      accion: datos.accion,
      // Date → ISO por toJSON; los montos Float se guardan como vienen.
      detalle: JSON.stringify(datos.detalle),
    },
  });
}
