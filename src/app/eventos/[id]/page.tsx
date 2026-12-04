import { Prisma } from "@prisma/client";
import { notFound, redirect } from "next/navigation";
import { agendaEvento } from "@/lib/agenda-proveedores";
import { fechaArgentina } from "@/lib/fechas";
import { auth } from "@/lib/auth";
import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { decimalEvento, equivalenteCobro, type MovimientoEvento } from "@/lib/detalle-evento";
import { TIPO_EVENTO } from "@/lib/estados";
import { etiquetasIngresos, proximoNumeroDePago } from "@/lib/ingresos";
import { fetchCompromisosResumenForEventoRaw } from "@/lib/pago-proveedor-raw";
import { esMovimientoPago } from "@/lib/pagos-proveedor-utils";
import { prisma } from "@/lib/prisma";
import { saldosCajaPorMoneda } from "@/lib/saldos-caja";
import { AppShell } from "@/components/layout/app-shell";
import { SectionHeading } from "@/components/layout/section-heading";
import { Button } from "@/components/ui/button";
import { presupuestoVigenteDeEvento } from "@/lib/presupuestos/vigente";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { EventoDetalle } from "@/components/eventos/evento-detalle";
import { CargaRapida, type TipoMov } from "@/components/eventos/carga-rapida";
import { SeccionesNav, type ItemSeccion, type SeccionId } from "@/components/eventos/secciones-nav";
import { PresupuestosDelEvento } from "@/components/eventos/resumen-evento";
import { ResumenGastosEvento } from "@/components/eventos/resumen-gastos-evento";
import { ResumenMovimientosEvento } from "@/components/eventos/resumen-movimientos-evento";
import { EstadoProveedoresEvento } from "@/components/eventos/estado-proveedores-evento";
import { EstadoDePagos } from "@/components/eventos/detalles-estado-pagos";
import { DatosSeguroEvento, DetallesEventoBasico } from "@/components/eventos/detalles-evento-basico";

const SECCIONES: SeccionId[] = ["resumen", "cobros", "pagos", "utileros", "caja"];

export default async function EventoPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ s?: string; compromiso?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");
  const permisos = session.user.permisos;
  const isAdmin = session.user.role === "ADMIN";
  const { id } = await params;
  const { s, compromiso } = await searchParams;
  const pedida = SECCIONES.includes(s as SeccionId) ? s as SeccionId : "resumen";

  const evento = await prisma.evento.findUnique({
    where: { id },
    include: {
      pagosProveedores: { include: { proveedor: { select: { nombre: true, razonSocial: true } }, rubro: { select: { nombre: true } } } },
      diasUtileros: { include: { utilero: { select: { id: true, nombre: true } } } },
      utilerosEnEvento: { include: { utilero: { select: { id: true, nombre: true } } } },
      ingresos: true,
      cajaChica: true,
    },
  });
  if (!evento) notFound();

  const verCobros = permisos.eventoVerTabIngresos;
  const verEstadoCobros = permisos.eventoVerDetallePresupuestoCobros && permisos.verMontosPresupuesto;
  const verPagosRealizados = permisos.verMovimientosProveedorDetalle || permisos.registrarPagosProveedorMovimiento;
  const verPagos = permisos.cargaCompromisosProveedor || verPagosRealizados;
  const verUtileros = isAdmin || permisos.planillaUtilerosAgregar || permisos.planillaUtilerosEditarTareas ||
    permisos.planillaUtilerosVerPagosDetalle || permisos.planillaUtilerosEliminar;
  const verCaja = permisos.cajaChicaVer;
  const verMovimientos = permisos.eventoVerFlujoPesos && (verCobros || verEstadoCobros || verPagosRealizados || verCaja);
  const verPresupuestos = permisos.navPresupuestos && verEstadoCobros;
  const verMontosUtileros = isAdmin || permisos.planillaUtilerosVerPagosDetalle;

  const pagosRealizados = evento.pagosProveedores.filter(esMovimientoPago);
  const cotizacionesPorId = new Map(evento.pagosProveedores.filter(p => !esMovimientoPago(p)).map(p => [p.id, p]));
  const cotizacionesConPagos = new Set(pagosRealizados.map(p => p.compromisoId));
  const items: ItemSeccion[] = [{ id: "resumen", label: "Detalle" }];
  if (verCobros) items.push({ id: "cobros", label: "Cobros", badge: evento.ingresos.length });
  if (verPagos) items.push({ id: "pagos", label: "Proveedores", badge: verPagosRealizados
    ? evento.pagosProveedores.length : evento.pagosProveedores.length - pagosRealizados.length });
  if (verUtileros) items.push({ id: "utileros", label: "Utileros", badge: evento.diasUtileros.length });
  if (verCaja) items.push({ id: "caja", label: "Caja chica", badge: evento.cajaChica.length });

  const activa = items.some(i => i.id === pedida) ? pedida : "resumen";
  const tiposPorSeccion: Record<SeccionId, TipoMov | null> = {
    resumen: null,
    cobros: isAdmin ? "INGRESO" : null,
    pagos: permisos.registrarPagosProveedorMovimiento ? "PROVEEDOR" : null,
    utileros: permisos.planillaUtilerosAgregar ? "UTILERO" : null,
    caja: verCaja ? "CAJA" : null,
  };
  const tipoCarga = tiposPorSeccion[activa];
  const puedeEliminarUtileros = activa === "utileros" && (isAdmin || permisos.planillaUtilerosEliminar);
  const puedeRegistrarPagosUtileros = isAdmin || permisos.planillaUtilerosRegistrarPagos;
  const tareasConPagosRestringidos = evento.diasUtileros.filter(t =>
    (!puedeRegistrarPagosUtileros && (t.montoTransferencia ?? 0) > 0) ||
    (!isAdmin && (t.montoEfectivo ?? 0) > 0));
  const tareasRestringidas = new Set(tareasConPagosRestringidos.map(t => t.id));
  const utilerosRestringidos = new Set(tareasConPagosRestringidos.map(t => t.utileroId));
  // Misma regla que DELETE /api/eventos/[id]/utileros/[utileroId].
  for (const p of evento.utilerosEnEvento) {
    if (
      (!puedeRegistrarPagosUtileros && (p.anticipo > 0 || (p.montoTransferencia ?? 0) > 0)) ||
      (!isAdmin && (p.montoEfectivo ?? 0) > 0)
    ) {
      utilerosRestringidos.add(p.utileroId);
    }
  }
  const utilerosRemovibles = puedeEliminarUtileros
    ? [...new Set([...evento.diasUtileros, ...evento.utilerosEnEvento].map(u => u.utileroId))]
      .filter(utileroId => !utilerosRestringidos.has(utileroId))
    : [];
  const [proveedores, utileros, compromisos, presupuestos, presupuestoVigente] = await Promise.all([
    activa === "pagos" && (tipoCarga || !verPagosRealizados) ? prisma.proveedorEvento.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, rubroId: true, rubro: { select: { nombre: true } } },
    }) : [],
    tipoCarga === "UTILERO" ? prisma.utilero.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, tarifaPorDia: true, tarifaArmado: true, tarifaGuardia: true, tarifaDesarmeEvento: true, tarifaDesarmeDepo: true },
    }) : [],
    activa === "pagos" ? fetchCompromisosResumenForEventoRaw(id) : [],
    activa === "resumen" && verPresupuestos ? prisma.presupuesto.findMany({
      where: { eventoId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, totalArs: true, totalUsd: true, presupuestoNro: true, createdAt: true },
    }) : [],
    activa === "resumen" && verEstadoCobros ? presupuestoVigenteDeEvento(id) : null,
  ]);
  const opcionesProveedor = proveedores.map(p => ({ id: p.id, nombre: p.nombre, rubroId: p.rubroId, rubroNombre: p.rubro.nombre }));
  const agenda = (activa === "resumen" || activa === "pagos") && verPagosRealizados ? agendaEvento(evento) : null;

  const movimientos: MovimientoEvento[] = [];
  const cajaEgresos = evento.cajaChica.filter(c => cajaSentidoEsEgreso(c.sentido));
  if (activa === "resumen" && (verMovimientos || permisos.eventoVerResumenTarjetas)) {
    const soloTotales = !verMovimientos;
    if (soloTotales || verCobros || verEstadoCobros) {
      const etiquetas = etiquetasIngresos(evento.ingresos);
      movimientos.push(...evento.ingresos.map((i): MovimientoEvento => ({
        id: `cobro-${i.id}`, fuente: "Cliente", fecha: i.fecha, monto: i.monto, metodo: i.metodoPago,
        tipoCambio: i.tipoCambio, factura: i.numeroFactura, sentido: "ingreso",
        detalle: [etiquetas.get(i.id), i.concepto].filter(Boolean).join(" · "),
      })));
    }
    if (soloTotales || verPagosRealizados) {
      movimientos.push(...pagosRealizados.map((p): MovimientoEvento => ({
        id: `pago-${p.id}`, fuente: "Proveedor", fecha: p.fecha, monto: p.monto, metodo: p.metodoPago,
        tipoCambio: p.tipoCambio, factura: p.numeroFactura, sentido: "egreso", detalle: p.concepto || p.proveedor.nombre,
        tercero: p.proveedor.nombre, rubro: p.rubro.nombre,
      })));
    }
    if (soloTotales || verCaja) {
      movimientos.push(...cajaEgresos.map((c): MovimientoEvento => ({
        id: `caja-${c.id}`, fuente: "Caja chica", fecha: c.fecha, monto: c.monto, metodo: c.metodoPago,
        tipoCambio: c.tipoCambio, sentido: "egreso", detalle: c.concepto || "Gasto de caja chica",
      })));
    }
    // Jornales de utileros: costo devengado del evento en ARS (un egreso por
    // utilero, a la fecha del evento). Solo para quien puede ver montos de
    // utileros, también en la vista de solo totales: la suma ya es un monto de
    // utileros. Sin ese permiso el resumen se marca como parcial.
    if (verMontosUtileros) {
      const porUtilero = new Map<string, { nombre: string; total: Prisma.Decimal; tareas: number }>();
      for (const t of evento.diasUtileros) {
        const g = porUtilero.get(t.utileroId) ?? { nombre: t.utilero.nombre, total: new Prisma.Decimal(0), tareas: 0 };
        g.total = g.total.add(decimalEvento(t.monto));
        g.tareas += 1;
        porUtilero.set(t.utileroId, g);
      }
      movimientos.push(...[...porUtilero.entries()].map(([utileroId, g]): MovimientoEvento => ({
        id: `utilero-${utileroId}`, fuente: "Utileros", fecha: evento.fecha, monto: g.total.toNumber(),
        metodo: "TRANSF_ARS", metodoLabel: "Costo de jornales", sentido: "egreso",
        detalle: `${g.tareas} ${g.tareas === 1 ? "tarea" : "tareas"}`, tercero: g.nombre, rubro: "Utileros",
      })));
    }
  }

  const pagosParaGrafico = activa === "resumen" && permisos.eventoVerGraficoGastos ? pagosRealizados.flatMap(p => {
    const monto = equivalenteCobro(p.monto, p.metodoPago, p.tipoCambio, evento.tipoCambioUsd);
    return monto === null ? [] : [{ monto: monto.toNumber(), concepto: p.concepto,
      proveedor: { nombre: p.proveedor.nombre }, rubro: { nombre: p.rubro.nombre } }];
  }) : [];
  const cajaParaGrafico = activa === "resumen" && permisos.eventoVerGraficoGastos ? cajaEgresos.flatMap(c => {
    const monto = equivalenteCobro(c.monto, c.metodoPago, c.tipoCambio, evento.tipoCambioUsd);
    return monto === null ? [] : [{ monto: monto.toNumber(), concepto: c.concepto, sentido: c.sentido,
      empleadaEncargada: c.empleadaEncargada }];
  }) : [];

  let tcSugerido: number | null = null;
  if (tipoCarga && tipoCarga !== "UTILERO") {
    const movs = tipoCarga === "INGRESO" ? evento.ingresos : tipoCarga === "CAJA" ? evento.cajaChica : pagosRealizados;
    tcSugerido = movs.filter(m => m.tipoCambio && m.tipoCambio > 0)
      .sort((a, b) => b.fecha.getTime() - a.fecha.getTime())[0]?.tipoCambio ?? evento.tipoCambioUsd;
    if (tcSugerido === null && isAdmin) {
      const ultimoPago = await prisma.pagoProveedor.findFirst({
        where: { tipoCambio: { gt: 0 } },
        orderBy: { fecha: "desc" },
        select: { tipoCambio: true },
      });
      tcSugerido = ultimoPago?.tipoCambio ?? null;
    }
  }

  const fichaEvento = {
    nombre: evento.nombre, fecha: evento.fecha, fechaFin: evento.fechaFin, tipo: evento.tipo, cliente: evento.cliente,
    descripcion: evento.descripcion, organizadora: evento.organizadora, provincia: evento.provincia, localidad: evento.localidad,
    lugar: evento.lugar, direccion: evento.direccion, seguroBeneficiarios: evento.seguroBeneficiarios,
    seguroContacto: evento.seguroContacto, seguroRequisitos: evento.seguroRequisitos,
  };
  const fechaEvento = fechaArgentina(evento.fecha).split("-").reverse().join("/");

  return (
    <AppShell>
      <nav aria-label="Ruta del evento" className="mb-2">
        <Button href="/eventos" variant="ghost">← Eventos</Button>
      </nav>
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-neutral-950 sm:text-[28px]">{evento.nombre}</h1>
            <EstadoEventoBadge estado={evento.estado} dot />
          </div>
          <p className="mt-1.5 text-[13px] text-neutral-500">
            {[TIPO_EVENTO[evento.tipo] ?? evento.tipo, evento.cliente, fechaEvento].join(" · ")}
          </p>
        </div>
        {isAdmin && <Button href={`/eventos/${id}/editar`} variant="secondary" className="self-start">Editar evento</Button>}
      </header>
      <SeccionesNav items={items} activa={activa} />
      {tipoCarga && (
        <div id="registrar-movimiento" className="mb-6 scroll-mt-24">
          <CargaRapida key={`${activa}-${compromiso ?? ""}`}
            eventoId={id} tipo={tipoCarga}
            compromisoInicial={tipoCarga === "PROVEEDOR" ? compromiso : undefined}
            proveedores={tipoCarga === "PROVEEDOR" ? opcionesProveedor : []}
            utileros={utileros}
            tareasRegistradas={tipoCarga === "UTILERO" ? evento.diasUtileros.map(({ utileroId, tipo }) => ({ utileroId, tipo })) : []}
            puedeEditarTareas={permisos.planillaUtilerosEditarTareas}
            compromisos={tipoCarga === "PROVEEDOR" ? compromisos : []}
            nombreUsuario={session.user.name ?? session.user.email ?? ""}
            puedeCargarCompromiso={isAdmin || permisos.cargaCompromisosProveedor}
            proximoPago={tipoCarga === "INGRESO" ? proximoNumeroDePago(evento.ingresos) : 1}
            tcSugerido={tcSugerido}
          />
        </div>
      )}
      {activa === "resumen" ? (
        <div className="space-y-8 sm:space-y-10">
          <div className={`grid items-start gap-5 ${verEstadoCobros ? "xl:grid-cols-2" : ""}`}>
            <DetallesEventoBasico evento={fichaEvento} />
            {verEstadoCobros && <EstadoDePagos evento={evento} vigente={presupuestoVigente} ingresos={evento.ingresos} tipoCambioUsd={evento.tipoCambioUsd} />}
          </div>
          {(verMovimientos || permisos.eventoVerResumenTarjetas) && (
            <ResumenMovimientosEvento movimientos={movimientos} soloTotales={!verMovimientos} tcEvento={evento.tipoCambioUsd}
              sinJornales={!verMontosUtileros && evento.diasUtileros.length > 0}
              fuentesParciales={!verMontosUtileros || (verMovimientos && !((verCobros || verEstadoCobros) && verPagosRealizados && verCaja))} />
          )}
          {agenda && <EstadoProveedoresEvento agenda={agenda} />}
          <div className={`grid items-start gap-5 ${verPresupuestos || verUtileros ? "xl:grid-cols-2" : ""}`}>
            <DatosSeguroEvento evento={fichaEvento} />
            {(verPresupuestos || verUtileros) && <div className="min-w-0 space-y-5">
              {verUtileros && <section>
                <SectionHeading title="Utileros" className="mb-3" />
                <div className="surface flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-sm text-neutral-500">{evento.diasArmado} {evento.diasArmado === 1 ? "día" : "días"} de armado · {new Set([...evento.diasUtileros, ...evento.utilerosEnEvento].map(u => u.utileroId)).size} personas</p>
                  <Button href={`/eventos/${id}?s=utileros`} variant="secondary">Abrir planilla</Button>
                </div>
              </section>}
              {verPresupuestos && <PresupuestosDelEvento presupuestos={presupuestos} vigente={presupuestoVigente} eventoId={id} />}
            </div>}
          </div>
          {permisos.eventoVerGraficoGastos && (
            <details>
              <summary className="min-h-10 cursor-pointer py-2 text-lg font-semibold text-neutral-950">Análisis de costos del evento en ARS</summary>
              <ResumenGastosEvento pagos={pagosParaGrafico} cajaChica={cajaParaGrafico}
                diasUtileros={verMontosUtileros ? evento.diasUtileros.map(({ monto, tipo, utilero }) => ({ monto, tipo, utilero: { nombre: utilero.nombre } })) : []}
                sinJornales={!verMontosUtileros && evento.diasUtileros.length > 0}
                movimientosSinTc={pagosRealizados.length - pagosParaGrafico.length + cajaEgresos.length - cajaParaGrafico.length}
              />
            </details>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {activa === "pagos" && agenda && <EstadoProveedoresEvento agenda={agenda} enPagos puedeEditar={permisos.cargaCompromisosProveedor} puedePagar={permisos.registrarPagosProveedorMovimiento} />}
          <EventoDetalle
            evento={{
              id, fecha: evento.fecha, diasArmado: evento.diasArmado,
              tipoCambioUsd: activa !== "utileros" || isAdmin ? evento.tipoCambioUsd : undefined,
              pagosProveedores: activa === "pagos" && verPagosRealizados ? evento.pagosProveedores : [],
              ingresos: activa === "cobros" ? evento.ingresos : [],
              cajaChica: activa === "caja" ? evento.cajaChica : [],
              diasUtileros: activa === "utileros" ? evento.diasUtileros.map(({ id, dias, monto, tipo, utilero, utileroId }) => ({
                id, dias, monto: verMontosUtileros ? monto : 0, puedeEliminar: puedeEliminarUtileros && !tareasRestringidas.has(id),
                tipo, utilero, utileroId,
              })) : [],
              utilerosEnEvento: activa === "utileros" ? evento.utilerosEnEvento.map(({ id, utileroId, utilero, anticipo, montoTransferencia, montoEfectivo, metodoTransferencia, metodoEfectivo }) => ({
                id, utileroId, utilero,
                anticipo: verMontosUtileros ? anticipo : 0,
                montoTransferencia: verMontosUtileros ? montoTransferencia : null,
                montoEfectivo: verMontosUtileros ? montoEfectivo : null,
                metodoTransferencia: verMontosUtileros ? metodoTransferencia : null,
                metodoEfectivo: verMontosUtileros ? metodoEfectivo : null,
              })) : [],
            }}
            permisos={permisos}
            compromisosResumen={activa === "pagos" && !verPagosRealizados ? compromisos.map(({ id, proveedorNombre, rubroNombre, montoTotal, metodoPago, estado, concepto, fecha, fechaVencimiento }) => ({
              id, proveedorNombre, rubroNombre, montoTotal, metodoPago, estado, concepto, fecha, fechaVencimiento,
              tipoCambio: cotizacionesPorId.get(id)?.tipoCambio, tienePagos: cotizacionesConPagos.has(id),
            })) : []}
            proveedores={activa === "pagos" && !verPagosRealizados ? opcionesProveedor : []}
            saldosCaja={activa === "caja" ? saldosCajaPorMoneda(evento.cajaChica) : { saldoArs: "0.00", saldoUsd: "0.00" }}
            utilerosRemovibles={utilerosRemovibles}
            isAdmin={isAdmin}
            verMovimientos={verMovimientos}
            seccion={activa}
          />
        </div>
      )}
    </AppShell>
  );
}
