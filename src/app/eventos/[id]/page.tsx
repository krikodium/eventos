import { AgendaProveedores } from "@/components/dashboard/agenda-proveedores";
import { agendaEvento } from "@/lib/agenda-proveedores";
import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { TIPO_EVENTO } from "@/lib/estados";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { EventoDetalle } from "@/components/eventos/evento-detalle";
import { CargaRapida, type TipoMov } from "@/components/eventos/carga-rapida";
import { proximoNumeroDePago } from "@/lib/ingresos";
import { SeccionesNav, type ItemSeccion, type SeccionId } from "@/components/eventos/secciones-nav";
import { CabeceraFinanciera, PresupuestosDelEvento } from "@/components/eventos/resumen-evento";
import { ResumenGastosEvento } from "@/components/eventos/resumen-gastos-evento";
import { FichaEvento, EstadoDePagos } from "@/components/eventos/detalles-estado-pagos";
import { DetallesEventoBasico } from "@/components/eventos/detalles-evento-basico";
import { esMovimientoPago } from "@/lib/pagos-proveedor-utils";
import { fetchCompromisosResumenForEventoRaw } from "@/lib/pago-proveedor-raw";
import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { saldosCajaPorMoneda } from "@/lib/saldos-caja";
import {
  montoMovimientoEnArs,
  restarImportesArsSeguro,
  sumarImportesArsSeguro,
  sumarMovimientosEnArs,
} from "@/lib/cartera-eventos";

const SECCIONES: SeccionId[] = ["resumen", "cobros", "pagos", "utileros", "caja"];

export default async function EventoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ s?: string; compromiso?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");

  const { id } = await params;
  const { s, compromiso } = await searchParams;
  const pedida: SeccionId = SECCIONES.includes(s as SeccionId) ? (s as SeccionId) : "resumen";

  const evento = await prisma.evento.findUnique({
    where: { id },
    include: {
      pagosProveedores: { include: { proveedor: true, rubro: true } },
      diasUtileros: { include: { utilero: true } },
      utilerosEnEvento: { include: { utilero: true } },
      ingresos: true,
      cajaChica: true,
    },
  });

  if (!evento) notFound();

  const permisos = session.user.permisos;
  const isAdmin = session.user.role === "ADMIN";

  const [proveedoresCarga, utilerosCarga, presupuestos] = await Promise.all([
    prisma.proveedorEvento.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, rubroId: true, rubro: { select: { nombre: true } } },
    }),
    prisma.utilero.findMany({
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        tarifaPorDia: true,
        tarifaArmado: true,
        tarifaDesarmeEvento: true,
        tarifaDesarmeDepo: true,
        tarifaGuardia: true,
      },
    }),
    prisma.presupuesto
      .findMany({
        where: { eventoId: id },
        orderBy: { createdAt: "desc" },
        select: { id: true, evento: true, total: true, presupuestoNro: true, createdAt: true },
      })
      .catch(() => []),
  ]);

  const compromisosResumen = await fetchCompromisosResumenForEventoRaw(id);

  // TC para precargar pagos en USD: el último usado en este evento, si no el
  // de respaldo del evento, si no el último cargado en cualquier evento.
  const ultimoTcEvento = [...evento.ingresos, ...evento.pagosProveedores, ...evento.cajaChica]
    .filter((m) => m.tipoCambio && m.tipoCambio > 0)
    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())[0]?.tipoCambio;
  const tcSugerido =
    ultimoTcEvento ??
    evento.tipoCambioUsd ??
    (
      await prisma.pagoProveedor.findFirst({
        where: { tipoCambio: { gt: 0 } },
        orderBy: { fecha: "desc" },
        select: { tipoCambio: true },
      })
    )?.tipoCambio ??
    null;
  // El gráfico de gastos recibe todo en ARS. Lo que está en USD sin TC no se
  // puede graficar junto al resto y se informa aparte.
  const enArs = <T extends { monto: number; metodoPago: string; tipoCambio: number | null }>(filas: T[]) =>
    filas.flatMap((f) => {
      const ars = montoMovimientoEnArs(f, evento.tipoCambioUsd);
      return ars === null ? [] : [{ ...f, monto: ars }];
    });
  const pagosMov = evento.pagosProveedores.filter(esMovimientoPago);
  const pagosParaGrafico = enArs(pagosMov);
  const cajaParaGrafico = enArs(evento.cajaChica);
  const sinTcGrafico =
    pagosMov.length - pagosParaGrafico.length + (evento.cajaChica.length - cajaParaGrafico.length);

  // Todo se lleva a ARS con el TC del evento antes de sumar. Antes se sumaban
  // montos USD y ARS como si fueran la misma moneda.
  const tc = evento.tipoCambioUsd;
  const ingresosArs = sumarMovimientosEnArs(evento.ingresos, tc);
  const pagosArs = sumarMovimientosEnArs(evento.pagosProveedores.filter(esMovimientoPago), tc);
  const cajaArs = sumarMovimientosEnArs(
    evento.cajaChica.filter((c) => cajaSentidoEsEgreso(c.sentido)),
    tc
  );
  const totalIngresos = ingresosArs.totalArs;
  const totalUtileros = sumarImportesArsSeguro(evento.diasUtileros.map((d) => d.monto));
  const totalEgresos = sumarImportesArsSeguro([pagosArs.totalArs, totalUtileros, cajaArs.totalArs]);
  const balance = restarImportesArsSeguro(totalIngresos, totalEgresos);
  const movimientosUsdSinTc =
    ingresosArs.movimientosUsdSinTipoCambio +
    pagosArs.movimientosUsdSinTipoCambio +
    cajaArs.movimientosUsdSinTipoCambio;

  // Qué secciones ve este usuario, según sus permisos.
  const verCobros = permisos.eventoVerTabIngresos;
  const verPagos =
    permisos.cargaCompromisosProveedor ||
    permisos.verMovimientosProveedorDetalle ||
    permisos.registrarPagosProveedorMovimiento;
  const verUtileros =
    permisos.planillaUtilerosAgregar ||
    permisos.planillaUtilerosEditarTareas ||
    permisos.planillaUtilerosVerPagosDetalle;
  const verCaja = permisos.cajaChicaVer;

  const items: ItemSeccion[] = [{ id: "resumen", label: "Detalle" }];
  if (verCobros) items.push({ id: "cobros", label: "Cobros", badge: evento.ingresos.length });
  if (verPagos) items.push({ id: "pagos", label: "Pagos", badge: evento.pagosProveedores.length });
  if (verUtileros)
    items.push({ id: "utileros", label: "Utileros", badge: evento.diasUtileros.length });
  if (verCaja) items.push({ id: "caja", label: "Caja chica", badge: evento.cajaChica.length });

  // Si la sección pedida no está permitida, cae al detalle.
  const activa = items.some((i) => i.id === pedida) ? pedida : "resumen";

  // Cada sección carga su propio tipo de movimiento; null = sin permiso de alta.
  const tiposPorSeccion: Record<SeccionId, TipoMov | null> = {
    resumen: null,
    cobros: isAdmin ? "INGRESO" : null,
    pagos: isAdmin || permisos.registrarPagosProveedorMovimiento ? "PROVEEDOR" : null,
    utileros: isAdmin || permisos.planillaUtilerosAgregar ? "UTILERO" : null,
    caja: isAdmin || permisos.cajaChicaVer ? "CAJA" : null,
  };

  const fichaEvento = {
    nombre: evento.nombre,
    fecha: evento.fecha,
    tipo: evento.tipo,
    cliente: evento.cliente,
    descripcion: evento.descripcion,
    organizadora: evento.organizadora,
    provincia: evento.provincia,
    localidad: evento.localidad,
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        <nav className="mb-3 flex items-center gap-2 text-[13px] text-neutral-500">
          <Link href="/eventos" className="transition-colors hover:text-neutral-900">
            Eventos
          </Link>
          <span className="text-neutral-300">/</span>
          <span className="max-w-[220px] truncate font-medium text-neutral-900 sm:max-w-none">
            {evento.nombre}
          </span>
        </nav>

        <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-[-0.02em] text-neutral-950 sm:text-[28px]">
                {evento.nombre}
              </h1>
              <EstadoEventoBadge estado={evento.estado} dot />
            </div>
            <p className="mt-1.5 text-[13px] text-neutral-500">
              {TIPO_EVENTO[evento.tipo] ?? evento.tipo}
              <span className="mx-1.5 text-neutral-300">·</span>
              {evento.cliente}
              <span className="mx-1.5 text-neutral-300">·</span>
              {new Date(evento.fecha).toLocaleDateString("es-AR", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
          {isAdmin && (
            <Link
              href={`/eventos/${evento.id}/editar`}
              className="shrink-0 rounded-md border border-neutral-300 bg-white px-4 py-2 text-[13px] font-medium text-neutral-700 transition hover:bg-neutral-50"
            >
              Editar evento
            </Link>
          )}
        </header>

        <SeccionesNav items={items} activa={activa} />

        {activa === "pagos" && (permisos.verMovimientosProveedorDetalle || permisos.registrarPagosProveedorMovimiento) && (
          <AgendaProveedores eventos={[agendaEvento(evento)]} puedeEditar={permisos.cargaCompromisosProveedor} puedePagar={permisos.registrarPagosProveedorMovimiento} enEvento />
        )}
        {tiposPorSeccion[activa] && (
          <CargaRapida
            key={`${activa}-${compromiso ?? ""}`}
            compromisoInicial={compromiso}
            eventoId={evento.id}
            tipo={tiposPorSeccion[activa]}
            proveedores={proveedoresCarga.map((p) => ({
              id: p.id,
              nombre: p.nombre,
              rubroId: p.rubroId,
              rubroNombre: p.rubro.nombre,
            }))}
            utileros={utilerosCarga}
            compromisos={compromisosResumen}
            nombreUsuario={session.user.name ?? session.user.email ?? ""}
            puedeCargarCompromiso={isAdmin || permisos.cargaCompromisosProveedor}
            proximoPago={proximoNumeroDePago(evento.ingresos)}
            tcSugerido={tcSugerido}
          />
        )}

        {activa === "resumen" ? (
          <div className="space-y-6">
            {permisos.eventoVerResumenTarjetas && (
              <CabeceraFinanciera
                presupuesto={evento.presupuestoTotal ?? 0}
                cobrado={totalIngresos}
                egresos={totalEgresos}
                balance={balance}
                movimientosUsdSinTc={movimientosUsdSinTc}
              />
            )}

            {/* Ficha a la izquierda; a la derecha, lo accionable: cobros y presupuestos. */}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
              {permisos.eventoVerDetallePresupuestoCobros ? (
                <FichaEvento
                    evento={{
                      ...fichaEvento,
                      presupuestoTotal: evento.presupuestoTotal,
                      presupuestoNro: evento.presupuestoNro,
                      formaPagoAcordada: evento.formaPagoAcordada,
                      honorariosHC: evento.honorariosHC,
                      viaticosArmado: evento.viaticosArmado,
                    }}
                    ingresos={evento.ingresos}
                    tipoCambioUsd={evento.tipoCambioUsd}
                    mostrarResumen={!permisos.eventoVerResumenTarjetas}
                />
              ) : (
                <DetallesEventoBasico evento={fichaEvento} />
              )}

              <div className="space-y-6">
                {permisos.eventoVerDetallePresupuestoCobros && (
                  <EstadoDePagos
                    evento={{
                      ...fichaEvento,
                      presupuestoTotal: evento.presupuestoTotal,
                      presupuestoNro: evento.presupuestoNro,
                      formaPagoAcordada: evento.formaPagoAcordada,
                      honorariosHC: evento.honorariosHC,
                      viaticosArmado: evento.viaticosArmado,
                    }}
                    ingresos={evento.ingresos}
                    tipoCambioUsd={evento.tipoCambioUsd}
                    mostrarResumen={!permisos.eventoVerResumenTarjetas}
                  />
                )}
                <PresupuestosDelEvento presupuestos={presupuestos} eventoId={evento.id} />
              </div>
            </div>

            {permisos.eventoVerGraficoGastos && (
              <ResumenGastosEvento
                pagos={pagosParaGrafico}
                diasUtileros={evento.diasUtileros}
                cajaChica={cajaParaGrafico}
                movimientosSinTc={sinTcGrafico}
              />
            )}
          </div>
        ) : (
          <EventoDetalle
            evento={evento}
            permisos={permisos}
            compromisosResumen={compromisosResumen}
            proveedores={proveedoresCarga.map((p) => ({ id: p.id, nombre: p.nombre, rubroNombre: p.rubro.nombre }))}
            saldosCaja={saldosCajaPorMoneda(evento.cajaChica)}
            isAdmin={isAdmin}
            seccion={activa}
          />
        )}
      </main>
    </div>
  );
}
