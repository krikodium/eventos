import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fechaDesdeInput } from "@/lib/fechas";
import { parseMontoPositivo, resolverMetodoPago, tipoCambioMovimiento } from "@/lib/metodos-pago";
import { esTipoIngresoValido } from "@/lib/ingresos";
import { facturaValida } from "@/lib/movimientos-lote";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Solo admins pueden registrar ingresos" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { eventoId, monto, concepto, fecha, tipo, numeroFactura, metodoPago, tipoCambio } = body;
    if (!eventoId || monto == null) {
      return NextResponse.json({ error: "Faltan campos: eventoId, monto" }, { status: 400 });
    }
    const fechaMov = fecha ? fechaDesdeInput(fecha) : new Date();
    if (!fechaMov) {
      return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    }
    const montoValido = parseMontoPositivo(monto);
    const metodoPagoValido = resolverMetodoPago(metodoPago, "TRANSF_ARS");
    if (montoValido === null) {
      return NextResponse.json({ error: "El monto debe ser finito y mayor a cero" }, { status: 400 });
    }
    if (metodoPagoValido === null) {
      return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 });
    }
    // Antes se guardaba `tipo` sin validar: cualquier string entraba a la BD.
    const tipoIngreso = tipo ?? "PAGO";
    if (!esTipoIngresoValido(tipoIngreso)) {
      return NextResponse.json({ error: "Tipo de ingreso inválido" }, { status: 400 });
    }
    const factura = facturaValida(numeroFactura, metodoPagoValido);
    if (!factura.ok) {
      return NextResponse.json({ error: factura.error }, { status: 400 });
    }
    const tc = tipoCambioMovimiento(tipoCambio, metodoPagoValido);
    if (!tc.ok) {
      return NextResponse.json({ error: tc.error }, { status: 400 });
    }
    const ingreso = await prisma.ingreso.create({
      data: {
        eventoId,
        monto: montoValido,
        concepto: concepto || null,
        fecha: fechaMov,
        tipo: tipoIngreso,
        numeroFactura: factura.numeroFactura,
        tipoCambio: tc.tipoCambio,
        metodoPago: metodoPagoValido,
      },
    });
    return NextResponse.json(ingreso);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al crear ingreso" }, { status: 500 });
  }
}
