import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const perm = session.user.permisos;

  try {
    const { id } = await params;
    const body = await req.json();
    const { monto, dias, montoTransferencia, montoEfectivo } = body;

    const data: Record<string, unknown> = {};
    if (monto != null && monto !== "") {
      if (!perm.planillaUtilerosEditarTareas) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      const m = parseMontoNoNegativo(monto);
      if (m === null) return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
      data.monto = m;
    }
    if (dias != null && dias !== "") {
      if (!perm.planillaUtilerosEditarTareas) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      const d = parseDias(dias);
      if (d === null) {
        return NextResponse.json({ error: "Los días deben ser mayores a cero (de a medio día)" }, { status: 400 });
      }
      data.dias = d;
    }
    if (montoTransferencia !== undefined) {
      if (!perm.planillaUtilerosVerPagosDetalle) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      const t = parseMontoOpcional(montoTransferencia);
      if (!t.ok) return NextResponse.json({ error: "Monto de transferencia inválido" }, { status: 400 });
      data.montoTransferencia = t.valor;
    }
    if (montoEfectivo !== undefined) {
      if (!perm.planillaUtilerosVerPagosDetalle) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      const e = parseMontoOpcional(montoEfectivo);
      if (!e.ok) return NextResponse.json({ error: "Monto en efectivo inválido" }, { status: 400 });
      data.montoEfectivo = e.valor;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No hay campos para actualizar" }, { status: 400 });
    }

    const diaUtilero = await prisma.diaUtilero.update({
      where: { id },
      data,
    });
    return NextResponse.json(diaUtilero);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}
