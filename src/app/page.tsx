import Link from "next/link";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { columnasTareas, desplazarFecha, fechaJornadaUtilero } from "@/lib/agenda-utileros";
import { agendaEvento, type AgendaEvento } from "@/lib/agenda-proveedores";
import { esTipoTareaAgenda, puedeEditarTareaAgenda, puedeProgramarPago } from "@/lib/agenda-tareas";
import { fechaArgentina } from "@/lib/fechas";
import { presupuestosVigentesPorEvento, type PresupuestoVigente } from "@/lib/presupuestos/vigente";
import { TIPO_TAREA } from "@/lib/estados";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiBand } from "@/components/ui/kpi-band";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { CalendarioEventos, type EventoCalendario, type TareaCalendario, type TareaAgendaProgramada } from "@/components/dashboard/calendario-eventos";
import { AgendaProveedores } from "@/components/dashboard/agenda-proveedores";
import { ImportesPorMoneda } from "@/components/dashboard/importes-por-moneda";

const zonaHoraria = "America/Argentina/Buenos_Aires";
const fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fechaCompleta = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: zonaHoraria });
const horaLocal = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: zonaHoraria });

const datosEvento = {
  id: true, nombre: true, cliente: true, organizadora: true, fecha: true, estado: true,
} as const;

type EventoInicio = Prisma.EventoGetPayload<{ select: typeof datosEvento }>;
type UsuarioInicio = Session["user"];

function mensajeDb(error: unknown): string {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return "No hay conexión con la base de datos. Probá de nuevo en unos minutos.";
  }
  return "Ocurrió un error al cargar la información. Si persiste, avisá al administrador.";
}

function saludo(ahora: Date): string {
  const hora = Number(horaLocal.format(ahora));
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

function rangoMes(mes: string) {
  const inicio = new Date(`${mes}-01T00:00:00Z`);
  const fin = new Date(inicio);
  fin.setUTCMonth(fin.getUTCMonth() + 1);
  return { inicio, fin };
}

/** Incluye la medianoche UTC histórica y los horarios del día argentino. */
function intervalosArgentina(inicio: Date, fin?: Date): Prisma.DateTimeFilter[] {
  const desfaseArgentina = 3 * 60 * 60 * 1000;
  return [
    { equals: inicio },
    { gte: new Date(inicio.getTime() + desfaseArgentina),
      ...(fin ? { lt: new Date(fin.getTime() + desfaseArgentina), not: fin } : {}) },
  ];
}

async function leerAgendaProveedores(ahora: Date, hoy: string, mes: string) {
  const { inicio, fin } = rangoMes(mes);
  const ventanaInicio = new Date(`${hoy.slice(0, 7)}-01T00:00:00Z`);
  const ventanaFin = new Date(ventanaInicio);
  ventanaInicio.setUTCMonth(ventanaInicio.getUTCMonth() - 3);
  ventanaFin.setUTCMonth(ventanaFin.getUTCMonth() + 7);
  const cotizacionesDelMes = { rol: ROL_COMPROMISO, OR: intervalosArgentina(inicio, fin).map(fechaVencimiento => ({ fechaVencimiento })) };
  // Deuda que no puede quedar afuera por la ventana: cotizaciones vencidas o por
  // vencer respecto de HOY (no del mes visible) o sin vencimiento, de cualquier evento, con saldo.
  // El saldo se filtra en la base para no levantar todo el histórico. Es
  // conservador: solo descuenta pagos del mismo proveedor y la misma moneda con
  // métodos conocidos; el saldo exacto lo calcula agendaEvento en memoria.
  // Hoy + 8 días: cubre también "vence hoy" y "próximos 7 días" al mirar otro mes.
  const corte = new Date(`${hoy}T00:00:00Z`);
  corte.setUTCDate(corte.getUTCDate() + 8);
  const pendientes = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT c."id"
    FROM "PagoProveedor" c
    LEFT JOIN "PagoProveedor" p
      ON p."compromisoId" = c."id"
     AND p."eventoId" = c."eventoId"
     AND p."rol" = ${ROL_MOVIMIENTO}
     AND p."proveedorId" = c."proveedorId"
     AND (CASE WHEN p."metodoPago" IN ('TRANSF_USD', 'EFECTIVO_USD') THEN 'USD'
               WHEN p."metodoPago" IN ('TRANSF_ARS', 'EFECTIVO_ARS', 'EFECTIVO', 'TRANSFERENCIA') THEN 'ARS' END)
       = (CASE WHEN c."metodoPago" LIKE '%USD' THEN 'USD' ELSE 'ARS' END)
    WHERE c."rol" = ${ROL_COMPROMISO}
      AND (c."fechaVencimiento" IS NULL OR c."fechaVencimiento" < ${corte})
    GROUP BY c."id", c."monto"
    HAVING ROUND(c."monto"::numeric, 2) - COALESCE(SUM(ROUND(p."monto"::numeric, 2)), 0) > 0`);
  const idsPendientes = pendientes.map(fila => fila.id);
  const ventanaEventos = intervalosArgentina(ventanaInicio, ventanaFin);
  // Mismo predicado que la consulta (incluye la medianoche UTC histórica).
  const enVentana = (fecha: Date) => ventanaEventos.some(f =>
    f.equals ? fecha.getTime() === (f.equals as Date).getTime()
      : fecha >= (f.gte as Date) && fecha < (f.lt as Date) && fecha.getTime() !== (f.not as Date).getTime());
  const pagosVisibles: Prisma.PagoProveedorWhereInput = { OR: [
    { evento: { OR: ventanaEventos.map(fecha => ({ fecha })) } },
    cotizacionesDelMes,
    { compromiso: cotizacionesDelMes },
    ...(idsPendientes.length > 0 ? [{ id: { in: idsPendientes } }, { compromisoId: { in: idsPendientes } }] : []),
  ] };
  const eventos = await prisma.evento.findMany({
    where: { pagosProveedores: { some: pagosVisibles } },
    select: {
      id: true, nombre: true, fecha: true,
      pagosProveedores: {
        where: pagosVisibles,
        select: {
          id: true, monto: true, fecha: true, fechaVencimiento: true, concepto: true, metodoPago: true,
          rol: true, compromisoId: true, proveedorId: true, numeroFactura: true,
          proveedor: { select: { nombre: true } }, rubro: { select: { nombre: true } },
        },
      },
    },
    orderBy: { fecha: "asc" },
  });
  return eventos.flatMap(evento => {
    const agenda = agendaEvento(evento, ahora);
    if (enVentana(evento.fecha)) return [agenda];
    // Fuera de la ventana solo interesa lo pendiente o lo que vence en el mes visible.
    const saldos = agenda.saldos.filter(saldo => saldo.pendiente !== "0.00" || saldo.vencimiento?.startsWith(mes));
    return saldos.length > 0 ? [{ ...agenda, saldos }] : [];
  });
}

async function leerEventosParaAgenda(hoy: string) {
  const inicio = new Date(`${hoy}T00:00:00Z`);
  const fin = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 7, 1));
  return prisma.evento.findMany({
    where: { OR: intervalosArgentina(inicio, fin).map(fecha => ({ fecha })), estado: { in: ["BORRADOR", "CONFIRMADO", "EN_CURSO"] } },
    orderBy: [{ fecha: "asc" }, { nombre: "asc" }],
    select: { id: true, nombre: true },
  });
}

async function leerTareasProgramadas(mes: string, usuario: UsuarioInicio, verPagos: boolean) {
  const { inicio, fin } = rangoMes(mes);
  const visibles: Prisma.AgendaTareaWhereInput[] = [{ tipo: "TAREA", creadoPorId: usuario.id }];
  if (verPagos) visibles.push({ tipo: { in: ["PREPARAR_PAGO", "PAGO_PROGRAMADO"] } });
  const registros = await prisma.agendaTarea.findMany({
    where: { AND: [{ OR: intervalosArgentina(inicio, fin).map(fecha => ({ fecha })) }, { OR: visibles }] },
    orderBy: [{ fecha: "asc" }, { createdAt: "asc" }],
    select: { id: true, tipo: true, titulo: true, fecha: true, completadaAt: true, creadoPorId: true,
      eventoId: true, evento: { select: { nombre: true } } },
  });
  return registros.flatMap((tarea): TareaAgendaProgramada[] => esTipoTareaAgenda(tarea.tipo) ? [{
    id: tarea.id,
    tipo: tarea.tipo,
    titulo: tarea.titulo,
    fecha: fechaArgentina(tarea.fecha),
    eventoId: tarea.eventoId,
    nombreEvento: tarea.evento?.nombre ?? null,
    enlace: tarea.eventoId ? `/eventos/${tarea.eventoId}${tarea.tipo === "TAREA" ? "" : "?s=pagos"}` : undefined,
    completada: Boolean(tarea.completadaAt),
    puedeEditar: puedeEditarTareaAgenda(usuario, tarea),
  }] : []);
}

function vencimientosDelMes(agenda: AgendaEvento[], mes: string): TareaAgendaProgramada[] {
  return agenda.flatMap(evento => evento.saldos.flatMap(cotizacion =>
    cotizacion.vencimiento?.startsWith(mes) ? [{
      id: `vencimiento-${cotizacion.id}`,
      tipo: "VENCIMIENTO_PROVEEDOR",
      titulo: cotizacion.concepto ? `${cotizacion.proveedor} · ${cotizacion.concepto}` : cotizacion.proveedor,
      fecha: cotizacion.vencimiento,
      eventoId: evento.id,
      nombreEvento: evento.nombre,
      enlace: `/eventos/${evento.id}?s=pagos#cotizacion-${cotizacion.id}`,
      completada: cotizacion.pendiente === "0.00",
    }] : []
  ));
}

async function leerResumen(hoy: string, verMontosPresupuesto: boolean) {
  const inicioHoy = new Date(`${hoy}T00:00:00Z`);
  const { inicio, fin } = rangoMes(hoy.slice(0, 7));
  const desdeHoy = { OR: intervalosArgentina(inicioHoy).map(fecha => ({ fecha })) };
  const [esteMes, proximos, activos, borradores, recientes, proximoEvento] = await Promise.all([
    prisma.evento.count({ where: { OR: intervalosArgentina(inicio, fin).map(fecha => ({ fecha })) } }),
    prisma.evento.count({ where: desdeHoy }),
    prisma.evento.count({ where: { estado: { in: ["CONFIRMADO", "EN_CURSO"] } } }),
    prisma.evento.count({ where: { estado: "BORRADOR" } }),
    prisma.evento.findMany({ take: 6, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: datosEvento }),
    prisma.evento.findFirst({
      where: desdeHoy,
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
      select: datosEvento,
    }),
  ]);
  const vigentes = verMontosPresupuesto ? await presupuestosVigentesPorEvento(recientes.map(evento => evento.id)) : null;
  return { esteMes, proximos, activos, borradores, recientes, proximoEvento, vigentes };
}

async function leerCalendario(mes: string, puedeVerTareas: boolean) {
  const { inicio, fin } = rangoMes(mes);
  // Incluye eventos de los meses adyacentes si su armado o desarme cae en el mes consultado.
  const rango = puedeVerTareas ? intervalosArgentina(desplazarFecha(inicio, -2), desplazarFecha(fin, 3)) : intervalosArgentina(inicio, fin);
  const enRango = { OR: rango.map(fecha => ({ fecha })) };
  const [registros, grupos] = await Promise.all([
    prisma.evento.findMany({
      where: enRango,
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
      select: { id: true, nombre: true, cliente: true, fecha: true, estado: true, diasArmado: true },
    }),
    puedeVerTareas ? prisma.diaUtilero.groupBy({
      by: ["eventoId", "tipo"],
      where: { evento: enRango },
      _count: { _all: true },
    }).catch((error: unknown) => {
      console.error("[HomePage] Tareas de utileros:", error);
      return null;
    }) : [],
  ]);

  const eventos: EventoCalendario[] = [];
  const tareas: TareaCalendario[] = [];
  const gruposPorEvento = new Map<string, NonNullable<typeof grupos>[number][]>();
  for (const grupo of grupos ?? []) {
    const delEvento = gruposPorEvento.get(grupo.eventoId) ?? [];
    delEvento.push(grupo);
    gruposPorEvento.set(grupo.eventoId, delEvento);
  }

  for (const evento of registros) {
    const fecha = fechaArgentina(evento.fecha);
    const eventoDelMes = fecha.startsWith(mes);
    if (eventoDelMes) eventos.push({ id: evento.id, nombre: evento.nombre, cliente: evento.cliente, fecha, estado: evento.estado });

    const asignaciones = gruposPorEvento.get(evento.id);
    if (!asignaciones?.length) continue;

    const columnas = columnasTareas(evento.diasArmado, new Set(asignaciones.map(({ tipo }) => tipo)));
    const offsetPorTipo = new Map(columnas.map(({ tipo, offsetDias }) => [tipo, offsetDias]));
    for (const asignacion of asignaciones) {
      const { tipo } = asignacion;
      const offset = offsetPorTipo.get(tipo === "ARMADO" ? "ARMADO_1" : tipo);
      const fechaTarea = offset === undefined ? null : fechaArgentina(fechaJornadaUtilero(evento.fecha, offset));
      if (fechaTarea ? !fechaTarea.startsWith(mes) : !eventoDelMes) continue;
      tareas.push({
        eventoId: evento.id,
        nombreEvento: evento.nombre,
        tipo,
        nombre: TIPO_TAREA[tipo] ?? tipo,
        fecha: fechaTarea,
        cantidad: asignacion._count._all,
      });
    }
  }
  return { eventos, tareas, errorTareas: grupos === null };
}

function ResumenInicio({ esteMes, proximos, activos, borradores, proximoEvento }: Awaited<ReturnType<typeof leerResumen>>) {
  return (
    <KpiBand label="Resumen de eventos" template="repeat(4, minmax(0, 1fr)) minmax(0, 1.6fr)" items={[
      { label: "Este mes", value: esteMes },
      { label: "Próximos", value: proximos },
      { label: "Activos", value: activos },
      { label: "Borradores", value: borradores },
      {
        label: "Próximo evento",
        value: proximoEvento ? (
          <Link href={`/eventos/${proximoEvento.id}`} className="inline-flex min-h-11 flex-col justify-center text-sm hover:text-accent-700">
            <span className="[overflow-wrap:anywhere]">{proximoEvento.nombre}</span>
            <span className="text-xs font-normal text-neutral-600 [overflow-wrap:anywhere]">
              {fechaCorta.format(new Date(fechaArgentina(proximoEvento.fecha)))} · {proximoEvento.cliente}
            </span>
          </Link>
        ) : <span className="text-sm">Sin próximos eventos</span>,
      },
    ]} />
  );
}

function EventosRecientes({ eventos, vigentes }: {
  eventos: EventoInicio[];
  vigentes: Map<string, PresupuestoVigente> | null;
}) {
  return (
    <section>
      <SectionHeading title="Eventos recientes" className="mb-3" actions={
        <Button href="/eventos" variant="secondary">Ver todos</Button>
      } />
      <div className="surface">
        {eventos.length === 0 ? <EmptyState compact title="Todavía no hay eventos cargados" /> : (
          <ul className="divide-y divide-border-subtle">
            {eventos.map((evento) => {
              const fecha = fechaArgentina(evento.fecha);
              const presupuesto = vigentes?.get(evento.id);
              return (
                <li key={evento.id}>
                  <Link href={`/eventos/${evento.id}`} className="grid min-h-14 items-center gap-x-4 gap-y-2 rounded-md px-4 py-3 hover:bg-neutral-50 focus-visible:-outline-offset-2 sm:grid-cols-[minmax(0,1.5fr)_auto_minmax(0,1fr)_auto] sm:px-5">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-neutral-950 [overflow-wrap:anywhere]">{evento.nombre}</span>
                      <span className="block text-xs text-neutral-600 [overflow-wrap:anywhere]">{evento.cliente}{evento.organizadora ? ` · ${evento.organizadora}` : ""}</span>
                    </span>
                    <time dateTime={fecha} className="text-xs font-medium tabular-nums text-neutral-700">{fechaCorta.format(new Date(fecha))}</time>
                    <span className="text-xs text-neutral-700">
                      {presupuesto && <>
                        <span className="sr-only">Presupuesto vigente</span>
                        {presupuesto.pendienteConversion ? "Presupuesto pendiente de conversión" : <ImportesPorMoneda importes={presupuesto.totales} />}
                      </>}
                    </span>
                    <span><EstadoEventoBadge estado={evento.estado} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const [{ mes: mesPedido }, session] = await Promise.all([searchParams, auth()]);
  if (!session?.user?.id || !session.user.permisos) redirect("/login");

  const ahora = new Date();
  const hoy = fechaArgentina(ahora);
  const mes = typeof mesPedido === "string" && /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : hoy.slice(0, 7);
  const isAdmin = session.user.role === "ADMIN";
  const puedeUsarAgenda = !session.user.sinVerificar;
  const permisos = session.user.permisos;
  const verPagos = permisos.verMovimientosProveedorDetalle || permisos.registrarPagosProveedorMovimiento;
  const verTareas = permisos.planillaUtilerosAgregar || permisos.planillaUtilerosEditarTareas ||
    permisos.planillaUtilerosVerPagosDetalle || (isAdmin && permisos.planillaUtilerosEditarDiasArmado);

  const [resumen, calendario, programadas, agendaResult, opcionesAgenda] = await Promise.allSettled([
    leerResumen(hoy, permisos.verMontosPresupuesto),
    leerCalendario(mes, verTareas),
    puedeUsarAgenda ? leerTareasProgramadas(mes, session.user, verPagos) : [],
    verPagos ? leerAgendaProveedores(ahora, hoy, mes) : [],
    puedeUsarAgenda ? leerEventosParaAgenda(hoy) : [],
  ]);

  if (resumen.status === "rejected") console.error("[HomePage] Resumen de eventos:", resumen.reason);
  if (calendario.status === "rejected") console.error("[HomePage] Calendario:", calendario.reason);
  if (programadas.status === "rejected") console.error("[HomePage] Tareas programadas:", programadas.reason);
  if (agendaResult.status === "rejected") console.error("[HomePage] Agenda de proveedores:", agendaResult.reason);
  if (opcionesAgenda.status === "rejected") console.error("[HomePage] Eventos para agendar:", opcionesAgenda.reason);
  const agenda = agendaResult.status === "fulfilled" ? agendaResult.value : [];
  const tareasProgramadas = [
    ...(programadas.status === "fulfilled" ? programadas.value : []),
    ...vencimientosDelMes(agenda, mes),
  ];
  const puedeCrear = puedeUsarAgenda && programadas.status === "fulfilled";
  const nombre = session.user.name?.trim().split(/\s+/)[0] || "Usuario";

  return (
    <AppShell>
      <PageHeader eyebrow="Inicio" title={`${saludo(ahora)}, ${nombre}`}
        description={fechaCompleta.format(ahora).replace(/^./u, letra => letra.toLocaleUpperCase("es-AR"))}
        actions={<div className="flex flex-wrap gap-2">
          <Button href="/eventos" variant="secondary">Ver eventos</Button>
          {isAdmin && <Button href="/eventos/nuevo">Nuevo evento</Button>}
        </div>} />
      <div className="min-w-0 space-y-6">
        {resumen.status === "fulfilled"
          ? <ResumenInicio {...resumen.value} />
          : <Alert tone="danger">{mensajeDb(resumen.reason)}</Alert>}

        {calendario.status === "fulfilled" ? (
          <CalendarioEventos mes={mes} hoy={hoy} puedeVerTareas={verTareas} {...calendario.value}
            tareasProgramadas={tareasProgramadas} puedeCrearTarea={puedeCrear}
            puedeProgramarPago={puedeCrear && puedeProgramarPago(session.user)}
            eventosParaAgenda={opcionesAgenda.status === "fulfilled" ? opcionesAgenda.value : []}
            errorEventosParaAgenda={opcionesAgenda.status === "rejected"}
            errorTareasProgramadas={programadas.status === "rejected"} />
        ) : <Alert tone="danger">No se pudo cargar el calendario. Probá de nuevo en unos minutos.</Alert>}

        {verPagos && (agendaResult.status === "rejected"
          ? <Alert tone="danger">No se pudieron cargar los saldos de proveedores. Probá de nuevo en unos minutos.</Alert>
          : <AgendaProveedores eventos={agenda} puedeEditar={permisos.cargaCompromisosProveedor} puedePagar={permisos.registrarPagosProveedorMovimiento} />)}

        {resumen.status === "fulfilled" && <EventosRecientes eventos={resumen.value.recientes} vigentes={resumen.value.vigentes} />}
      </div>
    </AppShell>
  );
}
