import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { puedeVerFinanzas } from "@/lib/acceso-finanzas";
import { permisosDe } from "@/lib/permisos";
import { ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { construirRendicion } from "@/lib/rendicion";
import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";

/**
 * Rendición anual: eventos cuya FECHA DE EVENTO cae en el año pedido, con
 * todos sus movimientos (aunque el pago se haya hecho el año anterior).
 * Es la lógica de la planilla de cierre: se rinde el evento, no la caja.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !puedeVerFinanzas(session.user)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  // Finanzas muestra montos globales, pero el presupuesto pide además su permiso.
  const verPresupuesto = session.user.role === "ADMIN" || permisosDe(session.user)?.verMontosPresupuesto === true;

  const anioTexto = new URL(req.url).searchParams.get("anio") ?? "";
  if (!/^\d{4}$/.test(anioTexto)) {
    return NextResponse.json({ error: "Año inválido (YYYY)" }, { status: 400 });
  }
  const anio = Number(anioTexto);
  if (anio < 2000 || anio > 2100) {
    return NextResponse.json({ error: "Año fuera de rango" }, { status: 400 });
  }
  const desde = new Date(Date.UTC(anio, 0, 1));
  const hasta = new Date(Date.UTC(anio + 1, 0, 1));

  try {
    const [eventos, rango] = await Promise.all([
      prisma.evento.findMany({
        where: { fecha: { gte: desde, lt: hasta } },
        select: {
          id: true,
          nombre: true,
          cliente: true,
          fecha: true,
          estado: true,
          presupuestoTotal: verPresupuesto,
          tipoCambioUsd: true,
        },
      }),
      prisma.evento.aggregate({ _min: { fecha: true }, _max: { fecha: true } }),
    ]);
    const ids = eventos.map((e) => e.id);

    const [ingresos, pagos, utileros, caja] = await Promise.all([
      prisma.ingreso.findMany({
        where: { eventoId: { in: ids } },
        orderBy: { fecha: "asc" },
        select: {
          eventoId: true,
          monto: true,
          metodoPago: true,
          tipoCambio: true,
          fecha: true,
          tipo: true,
          concepto: true,
          numeroFactura: true,
        },
      }),
      prisma.pagoProveedor.findMany({
        where: { eventoId: { in: ids }, rol: ROL_MOVIMIENTO },
        orderBy: { fecha: "asc" },
        select: {
          eventoId: true,
          monto: true,
          metodoPago: true,
          tipoCambio: true,
          fecha: true,
          concepto: true,
          numeroFactura: true,
          rubroId: true,
          rubro: { select: { nombre: true } },
          proveedor: { select: { nombre: true } },
        },
      }),
      prisma.diaUtilero.findMany({
        where: { eventoId: { in: ids } },
        select: {
          eventoId: true,
          monto: true,
          tipo: true,
          dias: true,
          utilero: { select: { nombre: true } },
        },
      }),
      prisma.cajaChicaEvento.findMany({
        where: { eventoId: { in: ids } },
        orderBy: { fecha: "asc" },
        select: {
          eventoId: true,
          monto: true,
          metodoPago: true,
          tipoCambio: true,
          sentido: true,
          fecha: true,
          concepto: true,
          empleadaEncargada: true,
        },
      }),
    ]);

    const rendicion = construirRendicion({
      eventos: eventos.map((e) => ({ ...e, presupuestoTotal: verPresupuesto ? e.presupuestoTotal ?? null : null })),
      ingresos,
      pagos: pagos.map((p) => ({ ...p, rubroNombre: p.rubro.nombre })),
      utileros,
      caja,
    });

    const anioMin = rango._min.fecha?.getUTCFullYear() ?? anio;
    const anioMax = Math.max(rango._max.fecha?.getUTCFullYear() ?? anio, new Date().getUTCFullYear());
    const anios: number[] = [];
    for (let a = anioMax; a >= anioMin; a--) anios.push(a);

    return NextResponse.json({
      anio,
      anios,
      verPresupuesto,
      ...rendicion,
      // Detalle para el Excel: mismas hojas que la planilla de cierre.
      detalle: {
        ingresos: ingresos.map((i) => ({ ...i, fecha: i.fecha.toISOString() })),
        pagos: pagos.map((p) => ({
          eventoId: p.eventoId,
          fecha: p.fecha.toISOString(),
          rubro: p.rubro.nombre,
          proveedor: p.proveedor.nombre,
          concepto: p.concepto,
          metodoPago: p.metodoPago,
          numeroFactura: p.numeroFactura,
          monto: p.monto,
          // TC propio del pago (null = usa el del evento). Antes no se mandaba
          // y el Excel convertía los pagos USD con el TC del evento.
          tipoCambio: p.tipoCambio,
        })),
        utileros: utileros.map((u) => ({
          eventoId: u.eventoId,
          utilero: u.utilero.nombre,
          tarea: u.tipo,
          dias: u.dias,
          monto: u.monto,
        })),
        caja: caja
          .filter((c) => cajaSentidoEsEgreso(c.sentido))
          .map((c) => ({ ...c, fecha: c.fecha.toISOString() })),
      },
    });
  } catch (err) {
    console.error("GET rendicion:", err);
    return NextResponse.json({ error: "No se pudo armar la rendición" }, { status: 500 });
  }
}
