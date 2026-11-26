import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { decimalMonto } from "@/lib/cotizaciones";
import { ErrorNegocio, leerBodyObjeto, respuestaError } from "@/lib/errores-api";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { TAREAS_UTILERO } from "@/lib/utileros-evento";

type Tarifas = {
  tarifaPorDia: number;
  tarifaArmado: number | null;
  tarifaDesarmeEvento: number | null;
  tarifaDesarmeDepo: number | null;
  tarifaGuardia: number | null;
};

/** Precio sugerido por tarea (ARS). Mismo criterio que montoSugeridoUtilero de la UI. */
function getMontoDefault(utilero: Tarifas, tipo: string, dias: number): number {
  switch (tipo) {
    case "ARMADO_1":
    case "ARMADO_2":
    case "ARMADO":
      return utilero.tarifaArmado ?? utilero.tarifaPorDia;
    case "GUARDIA":
      return utilero.tarifaGuardia ?? utilero.tarifaPorDia;
    case "DESARME_EVENTO":
      return utilero.tarifaDesarmeEvento ?? utilero.tarifaPorDia;
    case "DESARME_DEPO":
      return utilero.tarifaDesarmeDepo ?? utilero.tarifaPorDia;
    case "EVENTO":
    default:
      // dias × tarifa en decimal exacto, redondeo HALF_UP a centavos.
      return decimalMonto(utilero.tarifaPorDia).mul(dias.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
  }
}

/**
 * Alta (o recarga) de una tarea de utilero en un evento. Montos en ARS.
 *
 * Permisos:
 * - crear una tarea nueva: admin, `planillaUtilerosAgregar` o `planillaUtilerosEditarTareas`;
 * - si la tarea (evento, utilero, tipo) ya existe, se pisa el monto: requiere
 *   `planillaUtilerosEditarTareas` (con solo "agregar" es un 403);
 * - montoTransferencia / montoEfectivo (legacy): `planillaUtilerosRegistrarPagos`.
 */
export async function POST(req: Request) {
  try {
    const s = await sesionApi();
    const p = s.permisos;
    exigirPermiso(s.isAdmin || p.planillaUtilerosAgregar || p.planillaUtilerosEditarTareas);

    const body = await leerBodyObjeto(req);
    const { eventoId, utileroId, dias, tipo, monto, montoTransferencia, montoEfectivo } = body;
    if (typeof eventoId !== "string" || typeof utileroId !== "string" || !eventoId || !utileroId || dias == null) {
      throw new ErrorNegocio(400, "Faltan campos: eventoId, utileroId, dias");
    }
    const tipoFinal = tipo === undefined || tipo === null || tipo === "" ? "EVENTO" : tipo;
    if (typeof tipoFinal !== "string" || !TAREAS_UTILERO.has(tipoFinal)) {
      throw new ErrorNegocio(400, "Tipo de tarea inválido");
    }

    const diasNum = parseDias(dias);
    if (diasNum === null) throw new ErrorNegocio(400, "Los días deben ser mayores a cero (de a medio día)");

    const transf = parseMontoOpcional(montoTransferencia === "" ? undefined : montoTransferencia);
    const efect = parseMontoOpcional(montoEfectivo === "" ? undefined : montoEfectivo);
    if (!transf.ok || !efect.ok) throw new ErrorNegocio(400, "Monto de pago inválido");
    if ((transf.valor != null || efect.valor != null) && !(s.isAdmin || p.planillaUtilerosRegistrarPagos)) {
      throw new ErrorNegocio(403, "No tenés permiso para registrar pagos a utileros");
    }

    const [evento, utilero] = await Promise.all([
      prisma.evento.findUnique({ where: { id: eventoId }, select: { id: true } }),
      prisma.utilero.findUnique({ where: { id: utileroId } }),
    ]);
    if (!evento) throw new ErrorNegocio(404, "Evento no encontrado");
    if (!utilero) throw new ErrorNegocio(404, "Utilero no encontrado");

    const montoFinal =
      monto != null && monto !== ""
        ? parseMontoNoNegativo(monto)
        : getMontoDefault(utilero, tipoFinal, diasNum);
    if (montoFinal === null) throw new ErrorNegocio(400, "Monto inválido");

    const data: { dias: number; monto: number; montoTransferencia?: number | null; montoEfectivo?: number | null } = {
      dias: diasNum,
      monto: montoFinal,
    };
    if (transf.valor != null) data.montoTransferencia = transf.valor;
    if (efect.valor != null) data.montoEfectivo = efect.valor;

    const diaUtilero = await prisma.$transaction(async (tx) => {
      const existing = await tx.diaUtilero.findUnique({
        where: { eventoId_utileroId_tipo: { eventoId, utileroId, tipo: tipoFinal } },
      });
      if (existing) {
        // Recargar una tarea existente pisa su monto: eso es editar, no agregar.
        exigirPermiso(
          s.isAdmin || p.planillaUtilerosEditarTareas,
          "Esa tarea ya está cargada: corregir su monto requiere permiso para editar tareas"
        );
        const actualizado = await tx.diaUtilero.update({ where: { id: existing.id }, data });
        await registrarAuditoria(tx, {
          entidad: "DIA_UTILERO",
          entidadId: existing.id,
          eventoId,
          usuarioId: s.usuarioId,
          accion: "EDITAR",
          detalle: { anterior: existing, cambios: data },
        });
        return actualizado;
      }
      const creado = await tx.diaUtilero.create({
        data: {
          eventoId,
          utileroId,
          tipo: tipoFinal,
          dias: data.dias,
          monto: data.monto,
          montoTransferencia: data.montoTransferencia ?? null,
          montoEfectivo: data.montoEfectivo ?? null,
        },
      });
      await registrarAuditoria(tx, {
        entidad: "DIA_UTILERO",
        entidadId: creado.id,
        eventoId,
        usuarioId: s.usuarioId,
        accion: "CREAR",
        detalle: creado,
      });
      return creado;
    });
    // Sin permiso para ver pagos de utileros, no se devuelven los montos de pago.
    if (!s.isAdmin && !p.planillaUtilerosVerPagosDetalle) {
      const { montoTransferencia: _t, montoEfectivo: _e, ...sinPagos } = diaUtilero;
      void _t;
      void _e;
      return NextResponse.json(sinPagos);
    }
    return NextResponse.json(diaUtilero);
  } catch (err) {
    return respuestaError(err, "POST dias-utilero", "Error al registrar tarea");
  }
}
