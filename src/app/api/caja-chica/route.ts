import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CAJA_SENTIDO_EGRESO, CAJA_SENTIDO_INGRESO } from "@/lib/caja-chica-pesos";
import { parseMontoPositivo, resolverMetodoPago, tipoCambioMovimiento } from "@/lib/metodos-pago";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.permisos?.cajaChicaVer) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { eventoId, monto, empleadaEncargada, concepto, metodoPago, sentido, tipoCambio } = body;
    if (!eventoId || monto == null || !empleadaEncargada) {
      return NextResponse.json(
        { error: "Faltan campos: eventoId, monto, empleadaEncargada" },
        { status: 400 }
      );
    }
    const mp = resolverMetodoPago(metodoPago, "EFECTIVO_ARS");
    const sd =
      sentido === CAJA_SENTIDO_INGRESO ? CAJA_SENTIDO_INGRESO : CAJA_SENTIDO_EGRESO;
    const montoNum = parseMontoPositivo(monto);
    if (montoNum === null) {
      return NextResponse.json({ error: "El monto debe ser finito y mayor a cero" }, { status: 400 });
    }
    if (mp === null) {
      return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 });
    }

    const evento = await prisma.evento.findUnique({
      where: { id: eventoId },
    });
    if (!evento) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // El TC ya no es requisito para registrar: un USD sin TC se guarda y los
    // informes en pesos lo señalan como pendiente de conversión.
    const tc = tipoCambioMovimiento(tipoCambio, mp);
    if (!tc.ok) {
      return NextResponse.json({ error: tc.error }, { status: 400 });
    }

    const caja = await prisma.cajaChicaEvento.create({
      data: {
        eventoId,
        monto: montoNum,
        sentido: sd,
        empleadaEncargada,
        concepto: concepto || null,
        metodoPago: mp,
        tipoCambio: tc.tipoCambio,
      },
    });
    return NextResponse.json(caja);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al registrar caja chica" }, { status: 500 });
  }
}
