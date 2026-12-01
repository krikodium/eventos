import Link from "next/link";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { columnasTareas, desplazarFecha, fechaJornadaUtilero } from "@/lib/agenda-utileros";
import { agendaEvento, fechaArgentina, type AgendaEvento } from "@/lib/agenda-proveedores";
import { esTipoTareaAgenda, puedeEditarTareaAgenda, puedeProgramarPago } from "@/lib/agenda-tareas";
import { TIPO_TAREA } from "@/lib/estados";
import { Navbar } from "@/components/layout/navbar";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { CalendarioEventos, type EventoCalendario, type TareaCalendario, type TareaAgendaProgramada } from "@/components/dashboard/calendario-eventos";
import { AgendaProveedores } from "@/components/dashboard/agenda-proveedores";

const zonaHoraria = "America/Argentina/Buenos_Aires";
const fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", year: "numeric", timeZone: zonaHoraria });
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
  const inicio = new Date(`${mes}-01T03:00:00Z`);
  const fin = new Date(inicio);
  fin.setUTCMonth(fin.getUTCMonth() + 1);
  return { inicio, fin };
}

async function leerAgendaProveedores(ahora: Date) {
  const eventos = await prisma.evento.findMany({
    where: { pagosProveedores: { some: {} } },
    select: {
      id: true, nombre: true, fecha: true,
      pagosProveedores: {
        select: {
          id: true, monto: true, fecha: true, fechaVencimiento: true, concepto: true, metodoPago: true,
          rol: true, compromisoId: true, proveedorId: true, numeroFactura: true,
          proveedor: { select: { nombre: true } }, rubro: { select: { nombre: true } },
        },
      },
    },
    orderBy: { fecha: "asc" },
  });
  return eventos.map(evento => agendaEvento(evento, ahora));
}

async function leerTareasProgramadas(mes: string, usuario: UsuarioInicio, verPagos: boolean) {
  const { inicio, fin } = rangoMes(mes);
  const visibles: Prisma.AgendaTareaWhereInput[] = [{ tipo: "TAREA", creadoPorId: usuario.id }];
  if (verPagos) visibles.push({ tipo: { in: ["PREPARAR_PAGO", "PAGO_PROGRAMADO"] } });
  const registros = await prisma.agendaTarea.findMany({
    where: { fecha: { gte: inicio, lt: fin }, OR: visibles },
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

async function leerResumen(hoy: string) {
  const inicioHoy = new Date(`${hoy}T03:00:00Z`);
  const { inicio, fin } = rangoMes(hoy.slice(0, 7));
  const [esteMes, proximos, activos, borradores, recientes, proximoEvento] = await Promise.all([
    prisma.evento.count({ where: { fecha: { gte: inicio, lt: fin } } }),
    prisma.evento.count({ where: { fecha: { gte: inicioHoy } } }),
    prisma.evento.count({ where: { estado: { in: ["CONFIRMADO", "EN_CURSO"] } } }),
    prisma.evento.count({ where: { estado: "BORRADOR" } }),
    prisma.evento.findMany({ take: 6, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: datosEvento }),
    prisma.evento.findFirst({
      where: { fecha: { gte: inicioHoy } },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
      select: datosEvento,
    }),
  ]);
  return { esteMes, proximos, activos, borradores, recientes, proximoEvento };
}

async function leerCalendario(mes: string, puedeVerTareas: boolean) {
  const { inicio, fin } = rangoMes(mes);
  // Incluye eventos de los meses adyacentes si su armado o desarme cae en el mes consultado.
  const rango = puedeVerTareas ? { gte: desplazarFecha(inicio, -2), lt: desplazarFecha(fin, 3) } : { gte: inicio, lt: fin };
  const [registros, grupos] = await Promise.all([
    prisma.evento.findMany({
      where: { fecha: rango },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
      select: { id: true, nombre: true, cliente: true, fecha: true, estado: true, diasArmado: true },
    }),
    puedeVerTareas ? prisma.diaUtilero.groupBy({
      by: ["eventoId", "tipo"],
      where: { evento: { fecha: rango } },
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
      const fechaTarea = offset === undefined ? null : fechaJornadaUtilero(evento.fecha, offset).toISOString().slice(0, 10);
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
  const indicadores = [
    { label: "Este mes", valor: esteMes },
    { label: "Próximos", valor: proximos },
    { label: "Activos", valor: activos },
    { label: "Borradores", valor: borradores },
  ];

  return (
    <section aria-label="Resumen de eventos" className="grid min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="min-w-0 px-4 py-4 sm:px-5">
        <p className="text-xs font-medium text-neutral-600">Próximo evento</p>
        {proximoEvento ? (
          <Link href={`/eventos/${proximoEvento.id}`} className="group mt-1.5 flex min-h-11 items-center justify-between gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600">
            <span className="min-w-0">
              <span className="block break-words text-base font-semibold text-neutral-950 group-hover:text-accent-800">{proximoEvento.nombre}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
                <time dateTime={fechaArgentina(proximoEvento.fecha)} className="font-medium text-neutral-800">{fechaCorta.format(proximoEvento.fecha)}</time>
                <span>{proximoEvento.cliente}</span>
              </span>
            </span>
            <span aria-hidden="true" className="text-lg font-medium text-accent-700">→</span>
          </Link>
        ) : (
          <p className="mt-2 text-sm text-neutral-600">Sin próximos eventos</p>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-neutral-100 bg-neutral-100 sm:grid-cols-4 lg:border-t-0 lg:border-l">
        {indicadores.map(({ label, valor }) => (
          <div key={label} className="flex min-w-0 flex-col justify-center bg-white px-4 py-3 sm:px-5">
            <dt className="text-xs font-medium text-neutral-600">{label}</dt>
            <dd className="mt-1 text-2xl leading-none font-semibold tracking-tight tabular-nums text-neutral-950">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EventosRecientes({ eventos }: { eventos: EventoInicio[] }) {
  return (
    <section aria-labelledby="titulo-eventos-recientes" className="min-w-0 rounded-xl border border-border-subtle bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3 sm:px-5">
        <h2 id="titulo-eventos-recientes" className="text-base font-semibold text-neutral-950">Últimos eventos cargados</h2>
        <Link href="/eventos" className="inline-flex min-h-9 items-center gap-1.5 rounded text-sm font-semibold text-accent-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600">
          Ver todos <span aria-hidden="true">→</span>
        </Link>
      </div>
      {eventos.length === 0 ? (
        <p className="px-5 py-7 text-sm text-neutral-600">Todavía no hay eventos cargados.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {eventos.map((evento) => (
            <li key={evento.id}>
              <Link href={`/eventos/${evento.id}`} className="group flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-4 py-3 hover:bg-accent-50/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 sm:px-5">
                <span className="min-w-[9rem] flex-1">
                  <span className="block break-words text-sm font-semibold text-neutral-950 group-hover:text-accent-800">{evento.nombre}</span>
                  <span className="mt-1 block break-words text-xs text-neutral-600">{evento.cliente}{evento.organizadora ? ` · ${evento.organizadora}` : ""}</span>
                </span>
                <time dateTime={fechaArgentina(evento.fecha)} className="text-xs font-medium tabular-nums text-neutral-700 sm:min-w-24">
                  {fechaCorta.format(evento.fecha)}
                </time>
                <EstadoEventoBadge estado={evento.estado} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const { mes: mesPedido } = await searchParams;
  const ahora = new Date();
  const hoy = fechaArgentina(ahora);
  const mes = typeof mesPedido === "string" && /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : hoy.slice(0, 7);
  const session = await auth();
  if (!session?.user?.id || !session.user.permisos) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const puedeUsarAgenda = !session.user.sinVerificar;
  const permisos = session.user.permisos;
  const verPagos = Boolean(permisos?.verMovimientosProveedorDetalle || permisos?.registrarPagosProveedorMovimiento);
  const verTareas = Boolean(permisos?.planillaUtilerosAgregar || permisos?.planillaUtilerosEditarTareas ||
    permisos?.planillaUtilerosVerPagosDetalle || (isAdmin && permisos?.planillaUtilerosEditarDiasArmado));
  const [resumen, calendario, programadas, agendaResult] = await Promise.allSettled([
    leerResumen(hoy),
    leerCalendario(mes, verTareas),
    puedeUsarAgenda ? leerTareasProgramadas(mes, session.user, verPagos) : [],
    verPagos ? leerAgendaProveedores(ahora) : [],
  ]);

  if (resumen.status === "rejected") console.error("[HomePage] Error al cargar indicadores de eventos:", resumen.reason);
  if (calendario.status === "rejected") console.error("[HomePage] Error al cargar calendario:", calendario.reason);

  if (programadas.status === "rejected") console.error("[HomePage] Tareas programadas:", programadas.reason);
  if (agendaResult.status === "rejected") console.error("[HomePage] Agenda proveedores:", agendaResult.reason);
  const agenda = agendaResult.status === "fulfilled" ? agendaResult.value : [];
  const tareasProgramadas = [
    ...(programadas.status === "fulfilled" ? programadas.value : []),
    ...vencimientosDelMes(agenda, mes),
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mx-auto w-full min-w-0 space-y-5 sm:space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-4">
            <div>
              <time dateTime={hoy} className="block text-sm font-medium text-neutral-600 first-letter:uppercase">{fechaCompleta.format(ahora)}</time>
              <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-neutral-950 sm:text-[2.125rem]">
                {saludo(ahora)}, {session.user.name?.trim().split(/\s+/)[0] || "Usuario"}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/eventos" className="btn btn-secondary">Ver eventos</Link>
              {isAdmin && <Link href="/eventos/nuevo" className="btn btn-primary">Nuevo evento</Link>}
            </div>
          </header>

          {resumen.status === "fulfilled" ? <ResumenInicio {...resumen.value} /> : (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">{mensajeDb(resumen.reason)}</p>
          )}

          {calendario.status === "fulfilled" ? (
            <CalendarioEventos mes={mes} hoy={hoy} puedeVerTareas={verTareas} {...calendario.value}
              tareasProgramadas={tareasProgramadas} puedeCrearTarea={puedeUsarAgenda && programadas.status === "fulfilled"}
              puedeProgramarPago={puedeUsarAgenda && programadas.status === "fulfilled" && puedeProgramarPago(session.user)}
              errorTareasProgramadas={programadas.status === "rejected"} />
          ) : (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">No se pudo cargar el calendario. Probá de nuevo en unos minutos.</p>
          )}

          {verPagos && (agendaResult.status === "rejected" ? (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">No se pudieron cargar los saldos de proveedores. Probá de nuevo en unos minutos.</p>
          ) : (
            <AgendaProveedores eventos={agenda} puedeEditar={Boolean(permisos?.cargaCompromisosProveedor)} puedePagar={Boolean(permisos?.registrarPagosProveedorMovimiento)} />
          ))}

          {resumen.status === "fulfilled" && <EventosRecientes eventos={resumen.value.recientes} />}
        </div>
      </main>
    </div>
  );
}
