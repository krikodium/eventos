import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseMontoOpcional } from "@/lib/metodos-pago";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.permisos?.planillaUtilerosVerPagosDetalle) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const { anticipo, montoTransferencia, montoEfectivo } = body;

    const data: Record<string, unknown> = {};
    for (const [campo, valor] of Object.entries({ anticipo, montoTransferencia, montoEfectivo })) {
      const r = parseMontoOpcional(valor);
      if (!r.ok) return NextResponse.json({ error: "Algún monto no es válido" }, { status: 400 });
      // El anticipo no admite null en la base: borrarlo es volverlo a cero.
      if (r.valor !== undefined) data[campo] = campo === "anticipo" ? (r.valor ?? 0) : r.valor;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No hay campos para actualizar" }, { status: 400 });
    }

    const utileroEnEvento = await prisma.utileroEnEvento.update({
      where: { id },
      data,
    });
    return NextResponse.json(utileroEnEvento);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}
