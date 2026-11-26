import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const {
      nombre,
      tarifaPorDia,
      tarifaArmado,
      tarifaDesarmeEvento,
      tarifaDesarmeDepo,
      tarifaGuardia,
    } = body;

    const data: Record<string, unknown> = {};
    if (nombre != null) {
      const limpio = typeof nombre === "string" ? nombre.trim() : "";
      if (!limpio) return NextResponse.json({ error: "El nombre no puede quedar vacío" }, { status: 400 });
      data.nombre = limpio;
    }
    if (tarifaPorDia != null) {
      const v = parseMontoNoNegativo(tarifaPorDia);
      if (v === null) return NextResponse.json({ error: "Tarifa por día inválida" }, { status: 400 });
      data.tarifaPorDia = v;
    }
    const opcionales = { tarifaArmado, tarifaDesarmeEvento, tarifaDesarmeDepo, tarifaGuardia };
    for (const [campo, valor] of Object.entries(opcionales)) {
      const r = parseMontoOpcional(valor);
      if (!r.ok) return NextResponse.json({ error: "Alguna tarifa no es un monto válido" }, { status: 400 });
      if (r.valor !== undefined) data[campo] = r.valor;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No hay campos para actualizar" }, { status: 400 });
    }

    const utilero = await prisma.utilero.update({
      where: { id },
      data,
    });
    return NextResponse.json(utilero);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al actualizar utilero" }, { status: 500 });
  }
}
