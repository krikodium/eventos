import type { DiaUtilero, Prisma } from "@prisma/client";
import { registrarAuditoria } from "./auditoria";
import { ErrorNegocio } from "./errores-api";

/** Error de negocio de tareas de utileros: `respuestaError` lo devuelve con su status. */
export class ErrorTareaUtilero extends ErrorNegocio {
  constructor(mensaje: string, status: number) {
    super(status, mensaje);
  }
}

export async function bloquearEventoParaTareas(tx: Prisma.TransactionClient, eventoId: string) {
  const eventos = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Evento" WHERE "id" = ${eventoId} FOR NO KEY UPDATE
  `;
  if (!eventos.length) throw new ErrorTareaUtilero("Evento no encontrado", 404);
}

type CambiosTarea = {
  dias?: number;
  monto?: number;
  montoTransferencia?: number | null;
  montoEfectivo?: number | null;
};

function fotoTarea(tarea: DiaUtilero) {
  return {
    tipo: tarea.tipo,
    utileroId: tarea.utileroId,
    dias: tarea.dias,
    moneda: "ARS",
    monto: String(tarea.monto),
    montoTransferencia: tarea.montoTransferencia === null ? null : String(tarea.montoTransferencia),
    montoEfectivo: tarea.montoEfectivo === null ? null : String(tarea.montoEfectivo),
  };
}

export function respuestaTarea(tarea: DiaUtilero, puedeVerPagos: boolean) {
  const { montoTransferencia, montoEfectivo, ...datos } = tarea;
  return puedeVerPagos ? { ...datos, montoTransferencia, montoEfectivo } : datos;
}

export async function actualizarTareaUtilero(
  tx: Prisma.TransactionClient,
  anterior: DiaUtilero,
  datos: CambiosTarea,
  usuarioId: string,
) {
  const cambio = Object.entries(datos).some(([campo, valor]) => (
    valor !== undefined && anterior[campo as keyof CambiosTarea] !== valor
  ));
  if (!cambio) return anterior;
  const nuevo = await tx.diaUtilero.update({ where: { id: anterior.id }, data: datos });
  await registrarAuditoria(tx, {
    entidad: "DIA_UTILERO", entidadId: nuevo.id, eventoId: nuevo.eventoId, usuarioId,
    accion: "EDITAR", detalle: { anterior: fotoTarea(anterior), nuevo: fotoTarea(nuevo) },
  });
  return nuevo;
}

/** Requiere el bloqueo del evento antes de leer, autorizar y escribir. */
export async function guardarTareaUtilero(
  tx: Prisma.TransactionClient,
  identidad: { eventoId: string; utileroId: string; tipo: string },
  datos: CambiosTarea & { dias: number; monto: number },
  permisos: { agregar: boolean; editar: boolean; usuarioId: string },
) {
  const tipos = identidad.tipo === "ARMADO" || identidad.tipo === "ARMADO_1"
    ? ["ARMADO", "ARMADO_1"]
    : [identidad.tipo];
  const anteriores = await tx.diaUtilero.findMany({
    where: { eventoId: identidad.eventoId, utileroId: identidad.utileroId, tipo: { in: tipos } },
  });
  const anterior = anteriores.find(({ tipo }) => tipo === identidad.tipo) ?? anteriores[0];
  if (anterior) {
    if (!permisos.editar) throw new ErrorTareaUtilero("La tarea ya está cargada. No tenés permiso para editarla.", 403);
    return actualizarTareaUtilero(tx, anterior, datos, permisos.usuarioId);
  }

  if (!permisos.agregar) throw new ErrorTareaUtilero("No tenés permiso para agregar tareas.", 403);
  const nuevo = await tx.diaUtilero.create({ data: { ...identidad, ...datos } });
  await registrarAuditoria(tx, {
    entidad: "DIA_UTILERO", entidadId: nuevo.id, eventoId: nuevo.eventoId, usuarioId: permisos.usuarioId,
    accion: "CREAR", detalle: fotoTarea(nuevo),
  });
  return nuevo;
}
