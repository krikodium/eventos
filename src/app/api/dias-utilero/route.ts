import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ErrorNegocio, leerBodyObjeto, respuestaError } from "@/lib/errores-api";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { esTipoTarea } from "@/lib/estados";
import { montoSugeridoUtilero } from "@/lib/tarifas-utileros";
import { bloquearEventoParaTareas, guardarTareaUtilero, respuestaTarea } from "@/lib/tareas-utileros";

/**
 * Alta (o recarga) de una tarea de utilero en un evento. Montos en ARS.
 *
 * Permisos:
 * - crear una tarea nueva: admin, `planillaUtilerosAgregar` o `planillaUtilerosEditarTareas`;
 * - si la tarea (evento, utilero, tipo) ya existe, se pisa el monto: requiere
 *   `planillaUtilerosEditarTareas` (con solo "agregar" es un 403);
 * - montoTransferencia (legacy): `planillaUtilerosRegistrarPagos`; montoEfectivo: solo admin.
 */
export async function POST(req: Request) {
  try {
    const s = await sesionApi();
    const p = s.permisos;
    exigirPermiso(s.isAdmin || p.planillaUtilerosAgregar || p.planillaUtilerosEditarTareas);

    const body = await leerBodyObjeto(req);
    const { eventoId, utileroId, dias, tipo, monto, montoTransferencia, montoEfectivo } = body;
    if (typeof eventoId !== "string" || typeof utileroId !== "string" || !eventoId.trim() || !utileroId.trim() || dias == null) {
      throw new ErrorNegocio(400, "Faltan campos: eventoId, utileroId, dias");
    }
    const tipoFinal = tipo === undefined || tipo === null || tipo === "" ? "EVENTO" : tipo;
    if (!esTipoTarea(tipoFinal)) throw new ErrorNegocio(400, "Tipo de tarea inválido");

    // Viáticos y extras van por tarea (un "día") y con monto obligatorio.
    const esAdicional = tipoFinal === "VIATICOS" || tipoFinal === "EXTRA";
    const diasNum = esAdicional ? 1 : parseDias(dias);
    if (diasNum === null) throw new ErrorNegocio(400, "Los días deben ser mayores a cero (de a medio día)");
    if (esAdicional && (monto == null || monto === "")) {
      throw new ErrorNegocio(400, "Ingresá el monto del viático o extra");
    }

    const transf = parseMontoOpcional(montoTransferencia === "" ? undefined : montoTransferencia);
    const efect = parseMontoOpcional(montoEfectivo === "" ? undefined : montoEfectivo);
    if (!transf.ok || !efect.ok) throw new ErrorNegocio(400, "Monto de pago inválido");
    if (transf.valor != null) {
      exigirPermiso(s.isAdmin || p.planillaUtilerosRegistrarPagos, "No tenés permiso para registrar pagos a utileros");
    }
    if (efect.valor != null) {
      exigirPermiso(s.isAdmin, "Solo un administrador puede registrar efectivo entregado");
    }

    const utilero = await prisma.utilero.findUnique({ where: { id: utileroId } });
    if (!utilero) throw new ErrorNegocio(404, "Utilero no encontrado");

    const montoFinal = parseMontoNoNegativo(
      monto != null && monto !== "" ? monto : montoSugeridoUtilero(utilero, tipoFinal, diasNum)
    );
    if (montoFinal === null) throw new ErrorNegocio(400, "Monto inválido");

    const data: { dias: number; monto: number; montoTransferencia?: number | null; montoEfectivo?: number | null } = {
      dias: diasNum,
      monto: montoFinal,
    };
    if (transf.valor != null) data.montoTransferencia = transf.valor;
    if (efect.valor != null) data.montoEfectivo = efect.valor;

    const tarea = await prisma.$transaction(async (tx) => {
      // Bloquea el evento (404 si no existe) antes de leer, autorizar y escribir.
      await bloquearEventoParaTareas(tx, eventoId);
      // Si la tarea ya existe, pisar su monto es editar: requiere EditarTareas.
      return guardarTareaUtilero(tx, { eventoId, utileroId, tipo: tipoFinal }, data, {
        agregar: s.isAdmin || p.planillaUtilerosAgregar || p.planillaUtilerosEditarTareas,
        editar: s.isAdmin || p.planillaUtilerosEditarTareas,
        usuarioId: s.usuarioId,
      });
    });
    // Sin permiso para ver pagos de utileros, no se devuelven los montos de pago.
    return NextResponse.json(respuestaTarea(tarea, s.isAdmin || p.planillaUtilerosVerPagosDetalle));
  } catch (err) {
    return respuestaError(err, "POST dias-utilero", "Error al registrar tarea");
  }
}
