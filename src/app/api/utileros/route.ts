import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";

/**
 * Catálogo con tarifas (montos ARS). Lo ven quienes tienen la sección
 * Utileros o cargan/editan la planilla de utileros de un evento.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const p = session.user.permisos;
  const permitido =
    session.user.role === "ADMIN" ||
    !!p?.navUtilerosCatalogo ||
    !!p?.planillaUtilerosAgregar ||
    !!p?.planillaUtilerosEditarTareas;
  if (!permitido) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const utileros = await prisma.utilero.findMany({ orderBy: { nombre: "asc" } });
  return NextResponse.json(utileros);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const body = await req.json();
    const { nombre, tarifaPorDia, tarifaArmado, tarifaDesarmeEvento, tarifaDesarmeDepo, tarifaGuardia } = body;
    const nombreLimpio = typeof nombre === "string" ? nombre.trim() : "";
    if (!nombreLimpio || tarifaPorDia == null) {
      return NextResponse.json({ error: "Faltan nombre o tarifa" }, { status: 400 });
    }
    const porDia = parseMontoNoNegativo(tarifaPorDia);
    const opcionales = [tarifaArmado, tarifaDesarmeEvento, tarifaDesarmeDepo, tarifaGuardia].map(parseMontoOpcional);
    if (porDia === null || opcionales.some((o) => !o.ok)) {
      return NextResponse.json({ error: "Alguna tarifa no es un monto válido" }, { status: 400 });
    }
    const [armado, desarmeEvento, desarmeDepo, guardia] = opcionales.map((o) => (o.ok ? (o.valor ?? null) : null));
    const utilero = await prisma.utilero.create({
      data: {
        nombre: nombreLimpio,
        tarifaPorDia: porDia,
        tarifaArmado: armado,
        tarifaDesarmeEvento: desarmeEvento,
        tarifaDesarmeDepo: desarmeDepo,
        tarifaGuardia: guardia,
      },
    });
    return NextResponse.json(utilero);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al crear utilero" }, { status: 500 });
  }
}
