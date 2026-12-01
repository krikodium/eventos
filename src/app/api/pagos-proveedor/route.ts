import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fechaDesdeInput, validarFechaLimite } from "@/lib/fechas";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { parseMontoPositivo, resolverMetodoPago, tipoCambioMovimiento } from "@/lib/metodos-pago";
import { facturaValida } from "@/lib/movimientos-lote";
import { verificarSaldoCotizaciones } from "@/lib/cotizaciones";
import { respuestaError } from "@/lib/errores-api";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.permisos) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const p = session.user.permisos;

  try {
    const body = await req.json();
    const { eventoId, proveedorId, monto, fecha, concepto, metodoPago, compromisoId, rol, numeroFactura, tipoCambio, fechaVencimiento } = body;

    if (!eventoId || !proveedorId || monto == null) {
      return NextResponse.json(
        { error: "Faltan campos: eventoId, proveedorId, monto" },
        { status: 400 }
      );
    }
    const limite = validarFechaLimite(fechaVencimiento);
    if (!limite.ok || (limite.fecha !== null && rol !== ROL_COMPROMISO)) {
      return NextResponse.json({ error: "La fecha límite debe ser válida y corresponde a una cotización" }, { status: 400 });
    }
    const vencimiento = limite.fecha;
    const evento = await prisma.evento.findUnique({ where: { id: String(eventoId) }, select: { id: true } });
    if (!evento) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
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

    const tc = tipoCambioMovimiento(tipoCambio, metodoPagoValido);
    if (!tc.ok) {
      return NextResponse.json({ error: tc.error }, { status: 400 });
    }
    // El rubro sale del proveedor en la base: es lo que clasifica el costo.
    const proveedor = await prisma.proveedorEvento.findUnique({
      where: { id: String(proveedorId) },
      select: { rubroId: true },
    });
    if (!proveedor) {
      return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 400 });
    }
    const rubroIdReal = proveedor.rubroId;
    const rolIn = rol === ROL_COMPROMISO ? ROL_COMPROMISO : ROL_MOVIMIENTO;
    const tieneCompromisoId = Boolean(compromisoId);

    if (rolIn === ROL_COMPROMISO) {
      if (!p.cargaCompromisosProveedor) {
        return NextResponse.json({ error: "No autorizado a cargar cotizaciones" }, { status: 403 });
      }
      if (tieneCompromisoId) {
        return NextResponse.json({ error: "Un compromiso no puede referenciar otro" }, { status: 400 });
      }
      const pago = await prisma.$transaction(async (tx) => {
      const creado = await tx.pagoProveedor.create({
        data: {
          eventoId,
          proveedorId,
          rubroId: rubroIdReal,
          monto: montoValido,
          fecha: fechaMov,
          concepto: concepto || null,
          metodoPago: metodoPagoValido,
          tipoCambio: tc.tipoCambio,
          fechaVencimiento: vencimiento,
          rol: ROL_COMPROMISO,
        },
      });
      await tx.pagoProveedorAuditoria.create({ data: { pagoId: creado.id, usuarioId: session.user.id, accion: "CREAR", detalle: JSON.stringify(creado) } });
      return creado;
      });
      return NextResponse.json(pago);
    }

    // MOVIMIENTO
    if (!p.registrarPagosProveedorMovimiento) {
      return NextResponse.json({ error: "No autorizado a registrar pagos" }, { status: 403 });
    }
    const factura = facturaValida(numeroFactura, metodoPagoValido);
    if (!factura.ok) {
      return NextResponse.json({ error: factura.error }, { status: 400 });
    }
    if (tieneCompromisoId) {
      const padre = await prisma.pagoProveedor.findFirst({
        where: { id: compromisoId as string, eventoId, rol: ROL_COMPROMISO },
      });
      if (!padre) {
        return NextResponse.json({ error: "Compromiso no encontrado para este evento" }, { status: 400 });
      }
      // Mismo proveedor y misma moneda: el saldo de la cotización suma sin convertir.
      if (padre.proveedorId !== proveedorId) {
        return NextResponse.json({ error: "El pago se imputa a una cotización de otro proveedor" }, { status: 400 });
      }
      if (padre.metodoPago.endsWith("_USD") !== metodoPagoValido.endsWith("_USD")) {
        return NextResponse.json(
          { error: "El pago tiene que ser en la misma moneda que la cotización a la que se imputa" },
          { status: 400 }
        );
      }
    }

    const pago = await prisma.$transaction(async (tx) => {
      // Con la cotización bloqueada: lo imputado + este pago no puede superar su monto.
      if (tieneCompromisoId) {
        await verificarSaldoCotizaciones(tx, {
          nuevos: new Map([[compromisoId as string, [montoValido]]]),
          esperado: new Map([[
            compromisoId as string,
            { eventoId: String(eventoId), proveedorId: String(proveedorId), esUsd: metodoPagoValido.endsWith("_USD") },
          ]]),
        });
      }
      const creado = await tx.pagoProveedor.create({
      data: {
        eventoId,
        proveedorId,
        rubroId: rubroIdReal,
        monto: montoValido,
        fecha: fechaMov,
        concepto: concepto || null,
        metodoPago: metodoPagoValido,
        numeroFactura: factura.numeroFactura,
        tipoCambio: tc.tipoCambio,
        rol: ROL_MOVIMIENTO,
        compromisoId: tieneCompromisoId ? (compromisoId as string) : null,
      },
    });
    await tx.pagoProveedorAuditoria.create({ data: { pagoId: creado.id, usuarioId: session.user.id, accion: "CREAR", detalle: JSON.stringify(creado) } });
    return creado;
    });
    return NextResponse.json(pago);
  } catch (err) {
    return respuestaError(err, "POST pago proveedor", "Error al crear pago");
  }
}
