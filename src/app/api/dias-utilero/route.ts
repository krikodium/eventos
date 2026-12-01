import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";
import { esTipoTarea } from "@/lib/estados";
import { montoSugeridoUtilero } from "@/lib/tarifas-utileros";
import { bloquearEventoParaTareas, ErrorTareaUtilero, guardarTareaUtilero, respuestaTarea } from "@/lib/tareas-utileros";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const perm = session.user.permisos;
  if (!perm.planillaUtilerosAgregar && !perm.planillaUtilerosEditarTareas) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => null);
    const { eventoId, utileroId, dias, tipo, monto, montoTransferencia, montoEfectivo } = body ?? {};
    if (typeof eventoId !== "string" || !eventoId.trim() || typeof utileroId !== "string" || !utileroId.trim() || dias == null) {
      return NextResponse.json(
        { error: "Faltan campos: eventoId, utileroId, dias" },
        { status: 400 }
      );
    }
    const tipoFinal = tipo ?? "EVENTO";
    if (!esTipoTarea(tipoFinal)) {
      return NextResponse.json({ error: "Tipo de tarea inválido" }, { status: 400 });
    }

    const utilero = await prisma.utilero.findUnique({ where: { id: utileroId } });
    if (!utilero) return NextResponse.json({ error: "Utilero no encontrado" }, { status: 404 });

    const esAdicional = tipoFinal === "VIATICOS" || tipoFinal === "EXTRA";
    const diasNum = esAdicional ? 1 : parseDias(dias);
    if (diasNum === null) {
      return NextResponse.json({ error: "Los días deben ser mayores a cero (de a medio día)" }, { status: 400 });
    }
    if (esAdicional && (monto == null || monto === "")) {
      return NextResponse.json({ error: "Ingresá el monto del viático o extra" }, { status: 400 });
    }
    const montoFinal = parseMontoNoNegativo(
      monto != null && monto !== "" ? monto : montoSugeridoUtilero(utilero, tipoFinal, diasNum),
    );
    if (montoFinal === null) {
      return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
    }
    const transf = parseMontoOpcional(montoTransferencia === "" ? undefined : montoTransferencia);
    const efect = parseMontoOpcional(montoEfectivo === "" ? undefined : montoEfectivo);
    if (!transf.ok || !efect.ok) {
      return NextResponse.json({ error: "Monto de pago inválido" }, { status: 400 });
    }

    // Pagos por tarea: no sumamos, reemplazamos/creamos
    const data: {
      dias: number;
      monto: number;
      montoTransferencia?: number | null;
      montoEfectivo?: number | null;
    } = {
      dias: diasNum,
      monto: montoFinal,
    };

    if (montoTransferencia != null && montoTransferencia !== "") {
      if (!perm.planillaUtilerosVerPagosDetalle) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      data.montoTransferencia = transf.valor ?? null;
    }
    if (montoEfectivo != null && montoEfectivo !== "") {
      if (!perm.planillaUtilerosVerPagosDetalle) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      data.montoEfectivo = efect.valor ?? null;
    }

    const tarea = await prisma.$transaction(async (tx) => {
      await bloquearEventoParaTareas(tx, eventoId);
      return guardarTareaUtilero(tx, { eventoId, utileroId, tipo: tipoFinal }, data, {
        agregar: perm.planillaUtilerosAgregar,
        editar: perm.planillaUtilerosEditarTareas,
        usuarioId: session.user.id,
      });
    });
    return NextResponse.json(respuestaTarea(tarea, perm.planillaUtilerosVerPagosDetalle));
  } catch (err) {
    if (err instanceof ErrorTareaUtilero) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error(err);
    return NextResponse.json({ error: "Error al registrar tarea" }, { status: 500 });
  }
}
