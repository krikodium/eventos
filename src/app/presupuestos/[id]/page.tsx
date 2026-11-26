import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";
import { EditorSectores, type SectorDTO } from "@/components/presupuestos/editor-sectores";
import { PanelEstadoPagos } from "@/components/presupuestos/panel-estado-pagos";
import { CabeceraPresupuesto } from "@/components/presupuestos/cabecera-presupuesto";
import { LegadoSoloLectura } from "@/components/presupuestos/legado-solo-lectura";
import type { LineaParaPago, PagoRegistrado } from "@/lib/presupuestos/estado-pagos";
import type { Moneda } from "@/lib/presupuestos/canal-pago";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";
import { totalesDePresupuesto } from "@/lib/presupuestos/totales";
import { idValido } from "@/lib/presupuestos/api";
import { ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { monedaDeMetodo } from "@/lib/montos-input";

export default async function PresupuestoDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/eventos");

  const { id } = await params;
  if (!idValido(id)) notFound();

  const presupuesto = await prisma.presupuesto.findUnique({
    where: { id },
    include: {
      eventoRef: { select: { id: true, nombre: true, estado: true } },
      sectores: {
        orderBy: { orden: "asc" },
        include: {
          lineas: {
            orderBy: { orden: "asc" },
            include: { proveedor: { select: { id: true, nombre: true } } },
          },
        },
      },
    },
  });
  if (!presupuesto) notFound();

  const pendienteConversion = tieneItemsPendientes(presupuesto);
  const totales = totalesDePresupuesto(presupuesto);

  const [proveedores, otrasVersiones, movimientos] = await Promise.all([
    pendienteConversion
      ? Promise.resolve([])
      : prisma.proveedorEvento.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    presupuesto.eventoId
      ? prisma.presupuesto.count({ where: { eventoId: presupuesto.eventoId, id: { not: id } } })
      : Promise.resolve(0),
    // Lo pagado sale de los movimientos del evento vinculado. Sin evento
    // todavía no hay plata girada: el panel muestra todo pendiente.
    presupuesto.eventoId
      ? prisma.pagoProveedor.findMany({
          where: { eventoId: presupuesto.eventoId, rol: ROL_MOVIMIENTO },
          select: { proveedorId: true, monto: true, metodoPago: true },
        })
      : Promise.resolve([]),
  ]);

  const pagos: PagoRegistrado[] = movimientos.map((m) => ({
    proveedorId: m.proveedorId,
    monto: m.monto,
    moneda: monedaDeMetodo(m.metodoPago),
  }));

  const sectores: SectorDTO[] = presupuesto.sectores.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    orden: s.orden,
    grupoOpcion: s.grupoOpcion,
    elegido: s.elegido,
    lineas: s.lineas.map((l) => ({
      id: l.id,
      sectorId: l.sectorId,
      orden: l.orden,
      item: l.item,
      descripcion: l.descripcion,
      cantidad: l.cantidad,
      costoUnitario: l.costoUnitario,
      precioUnitario: l.precioUnitario,
      moneda: l.moneda,
      canalPago: l.canalPago,
      proveedorId: l.proveedorId,
      aprobadoCliente: l.aprobadoCliente,
      deshabilitado: l.deshabilitado,
      proveedor: l.proveedor,
    })),
  }));

  const lineasParaPago: LineaParaPago[] = presupuesto.sectores.flatMap((s) =>
    s.lineas.map((l) => ({
      id: l.id,
      item: l.item,
      sectorNombre: s.nombre,
      sectorGrupoOpcion: s.grupoOpcion,
      sectorElegido: s.elegido,
      cantidad: l.cantidad,
      costoUnitario: l.costoUnitario,
      moneda: (l.moneda === "USD" ? "USD" : "ARS") as Moneda,
      canalPago: l.canalPago,
      proveedorId: l.proveedorId,
      proveedorNombre: l.proveedor?.nombre ?? null,
      deshabilitado: l.deshabilitado,
    }))
  );

  const cabecera = {
    id: presupuesto.id,
    evento: presupuesto.evento,
    cliente: presupuesto.cliente,
    empresa: presupuesto.empresa,
    fecha: presupuesto.fecha.toISOString().slice(0, 10),
    validez: presupuesto.validez,
    presupuestoNro: presupuesto.presupuestoNro,
    formaPago: presupuesto.formaPago,
  };

  const evento = presupuesto.eventoRef;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1480px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow={presupuesto.presupuestoNro ? `Presupuesto Nº ${presupuesto.presupuestoNro}` : "Presupuesto"}
          title={presupuesto.evento}
          description={
            evento
              ? `Versión del evento ${evento.nombre}${otrasVersiones ? ` · hay ${otrasVersiones} versión${otrasVersiones === 1 ? "" : "es"} más` : ""}.`
              : `Presupuesto libre para ${presupuesto.cliente}: todavía no tiene evento.`
          }
          status={pendienteConversion ? "Pendiente de conversión" : evento ? "Vinculado a evento" : "Sin evento"}
          actions={
            <div className="flex flex-wrap gap-2">
              <Link href="/presupuestos" className="btn btn-secondary btn-sm">
                ← Presupuestos
              </Link>
              {evento && (
                <Link href={`/presupuestos/nuevo?eventoId=${evento.id}`} className="btn btn-ghost btn-sm">
                  Nueva versión
                </Link>
              )}
            </div>
          }
        />

        <div className="space-y-6">
          <CabeceraPresupuesto presupuesto={cabecera} evento={evento} pendienteConversion={pendienteConversion} />

          {pendienteConversion ? (
            <LegadoSoloLectura presupuestoId={presupuesto.id} legado={presupuesto} />
          ) : (
            <>
              <EditorSectores
                presupuestoId={presupuesto.id}
                sectoresIniciales={sectores}
                proveedores={proveedores}
                totalesIniciales={totales}
                cabecera={{
                  evento: cabecera.evento,
                  cliente: cabecera.cliente,
                  empresa: cabecera.empresa,
                  fecha: cabecera.fecha,
                  validez: cabecera.validez,
                  presupuestoNro: cabecera.presupuestoNro,
                  formaPago: cabecera.formaPago,
                }}
              />
              {lineasParaPago.length > 0 && <PanelEstadoPagos lineas={lineasParaPago} pagos={pagos} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
