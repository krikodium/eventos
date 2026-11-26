import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseMontoOpcional } from "@/lib/metodos-pago";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.permisos?.planillaUtilerosVerPagosDetalle) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { eventoId, utileroId, anticipo, montoTransferencia, montoEfectivo } = body;
    if (!eventoId || !utileroId) {
      return NextResponse.json({ error: "Faltan eventoId o utileroId" }, { status: 400 });
    }

    const ant = parseMontoOpcional(anticipo);
    const transf = parseMontoOpcional(montoTransferencia);
    const efect = parseMontoOpcional(montoEfectivo);
    if (!ant.ok || !transf.ok || !efect.ok) {
      return NextResponse.json({ error: "Algún monto no es válido" }, { status: 400 });
    }
    const data = {
      anticipo: ant.valor ?? 0,
      montoTransferencia: transf.valor ?? null,
      montoEfectivo: efect.valor ?? null,
    };

    const existing = await prisma.utileroEnEvento.findUnique({
      where: { eventoId_utileroId: { eventoId, utileroId } },
    });

    const utileroEnEvento = existing
      ? await prisma.utileroEnEvento.update({
          where: { id: existing.id },
          data,
        })
      : await prisma.utileroEnEvento.create({
          data: { eventoId, utileroId, ...data },
        });
    return NextResponse.json(utileroEnEvento);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al guardar" }, { status: 500 });
  }
}
