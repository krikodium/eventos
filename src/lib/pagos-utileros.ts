import type { Prisma, UtileroEnEvento } from "@prisma/client";
import { registrarAuditoria } from "./auditoria";
import { parseMontoOpcional } from "./metodos-pago";
import { metodosPagoUtilero } from "./utileros-evento";

type DatosPago = {
  anticipo?: number;
  montoTransferencia?: number | null;
  montoEfectivo?: number | null;
};

export function validarPagoUtilero(body: Record<string, unknown>): { ok: true; datos: DatosPago } | { ok: false; error: string } {
  const anticipo = parseMontoOpcional(body.anticipo);
  const transferencia = parseMontoOpcional(body.montoTransferencia);
  const efectivo = parseMontoOpcional(body.montoEfectivo);
  if (!anticipo.ok || !transferencia.ok || !efectivo.ok) return { ok: false, error: "Algún monto no es válido" };
  if ([anticipo.valor, transferencia.valor, efectivo.valor].every(valor => valor === undefined)) {
    return { ok: false, error: "No hay campos para actualizar" };
  }
  return {
    ok: true,
    datos: {
      anticipo: anticipo.valor === undefined ? undefined : anticipo.valor ?? 0,
      montoTransferencia: transferencia.valor,
      montoEfectivo: efectivo.valor,
    },
  };
}

export function datosPagoUtilero(pago: UtileroEnEvento) {
  const { anticipo, montoTransferencia, montoEfectivo, metodoTransferencia, metodoEfectivo } = pago;
  return { anticipo, montoTransferencia, montoEfectivo, metodoTransferencia, metodoEfectivo };
}

export async function guardarPagoUtilero(
  tx: Prisma.TransactionClient,
  eventoId: string,
  utileroId: string,
  antes: UtileroEnEvento | null,
  datos: DatosPago,
  usuarioId: string
) {
  if (antes && Object.entries(datos).every(([campo, monto]) =>
    monto === undefined || antes[campo as keyof DatosPago] === monto
  )) return antes;

  // Moneda explícita: todo lo de utileros es ARS (ver utileros-evento.ts).
  const montos = {
    montoTransferencia: datos.montoTransferencia !== undefined ? datos.montoTransferencia : (antes?.montoTransferencia ?? null),
    montoEfectivo: datos.montoEfectivo !== undefined ? datos.montoEfectivo : (antes?.montoEfectivo ?? null),
  };
  const data = { ...datos, ...metodosPagoUtilero(montos) };
  const pago = antes
    ? await tx.utileroEnEvento.update({ where: { id: antes.id }, data })
    : await tx.utileroEnEvento.create({ data: { eventoId, utileroId, ...data } });
  await registrarAuditoria(tx, {
    entidad: "UTILERO_EVENTO", entidadId: pago.id, eventoId, usuarioId,
    accion: antes ? "EDITAR" : "CREAR",
    detalle: { antes: antes ? datosPagoUtilero(antes) : null, despues: datosPagoUtilero(pago) },
  });
  return pago;
}
