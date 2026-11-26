import Link from "next/link";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Navbar } from "@/components/layout/navbar";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";

import { CalendarioEventos } from "@/components/dashboard/calendario-eventos";
import { AgendaProveedores } from "@/components/dashboard/agenda-proveedores";
import { agendaEvento, fechaArgentina, type AgendaEvento } from "@/lib/agenda-proveedores";

type EventoReciente = {
  id: string;
  nombre: string;
  cliente: string;
  organizadora: string | null;
  fecha: Date;
  estado: string;
  tipo: string;
};

function mensajeDb(error: unknown): string {
  // El detalle técnico va al log del servidor; en pantalla, un mensaje accionable.
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return "No hay conexión con la base de datos. Probá de nuevo en unos minutos.";
  }
  return "Ocurrió un error al cargar la información. Si persiste, avisá al administrador.";
}

function saludo(): string {
  const hora = new Date().getHours();
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

const fechaFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: mesPedido } = await searchParams;
  const hoy = fechaArgentina(new Date());
  const mes = mesPedido && /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : hoy.slice(0, 7);
  const session = await auth();
  if (!session?.user) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const permisos = session.user.permisos;
  const verPagos = Boolean(permisos?.verMovimientosProveedorDetalle || permisos?.registrarPagosProveedorMovimiento);
  let agenda: AgendaEvento[] = [];
  let calendario: EventoReciente[] = [];
  let errorAgenda: string | null = null;
  let eventosMes = 0;
  let eventosProximos = 0;
  let eventosActivos = 0;
  let eventosBorrador = 0;
  let eventosRecientes: EventoReciente[] = [];
  let proximoEvento: EventoReciente | null = null;
  let errorCarga: string | null = null;

  try {
    const inicioHoy = new Date(`${hoy}T03:00:00Z`);
    const inicioMes = new Date(`${hoy.slice(0, 7)}-01T03:00:00Z`);
    const finMes = new Date(inicioMes);
    finMes.setUTCMonth(finMes.getUTCMonth() + 1);
    const inicioCalendario = new Date(`${mes}-01T03:00:00Z`);
    const finCalendario = new Date(inicioCalendario);
    finCalendario.setUTCMonth(finCalendario.getUTCMonth() + 1);
    const seleccion = {
      id: true,
      nombre: true,
      cliente: true,
      organizadora: true,
      fecha: true,
      estado: true,
      tipo: true,
    } as const;

    const [cantidadMes, proximos, activos, borradores, recientes, proximo, delMes] = await Promise.all([
      prisma.evento.count({ where: { fecha: { gte: inicioMes, lt: finMes } } }),
      prisma.evento.count({ where: { fecha: { gte: inicioHoy } } }),
      prisma.evento.count({ where: { estado: { in: ["CONFIRMADO", "EN_CURSO"] } } }),
      prisma.evento.count({ where: { estado: "BORRADOR" } }),
      prisma.evento.findMany({ take: 8, orderBy: { fecha: "desc" }, select: seleccion }),
      prisma.evento.findFirst({
        where: { fecha: { gte: inicioHoy } },
        orderBy: { fecha: "asc" },
        select: seleccion,
      }),
      prisma.evento.findMany({ where: { fecha: { gte: inicioCalendario, lt: finCalendario } }, orderBy: { fecha: "asc" }, select: seleccion }),
    ]);

    calendario = delMes;
    eventosMes = cantidadMes;
    eventosProximos = proximos;
    eventosActivos = activos;
    eventosBorrador = borradores;
    eventosRecientes = recientes;
    proximoEvento = proximo;
  } catch (error) {
    errorCarga = mensajeDb(error);
    console.error("[HomePage] Error al cargar indicadores de eventos:", error);
  }

  if (verPagos) {
    try {
      const conPagos = await prisma.evento.findMany({
        where: { pagosProveedores: { some: {} } },
        select: { id: true, nombre: true, fecha: true, pagosProveedores: { include: { proveedor: { select: { nombre: true } }, rubro: { select: { nombre: true } } } } },
        orderBy: { fecha: "asc" },
      });
      agenda = conPagos.map(e => agendaEvento(e));
    } catch (error) { console.error("[HomePage] Agenda proveedores:", error); errorAgenda = "No se pudieron cargar los saldos de proveedores. Probá de nuevo en unos minutos."; }
  }
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">
              Panel de eventos
            </p>
            <h1 className="mt-2 text-3xl font-medium tracking-[-0.03em] text-neutral-950 sm:text-[36px]">
              {saludo()}, {session.user.name?.split(" ")[0] ?? "Usuario"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-neutral-600">
              Tu agenda de eventos y los pagos a proveedores que necesitan atención.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/eventos"
              className="inline-flex items-center rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 transition hover:border-neutral-300 hover:bg-neutral-50"
            >
              Ver eventos
            </Link>
            {isAdmin && (
              <Link
                href="/eventos/nuevo"
                className="inline-flex items-center rounded-xl bg-accent-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-700"
              >
                Nuevo evento
              </Link>
            )}
          </div>
        </header>

        {errorCarga ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <h2 className="text-sm font-semibold">No se pudieron cargar los indicadores de eventos</h2>
            <p className="mt-2 text-sm">{errorCarga}</p>
          </section>
        ) : (
          <>
            <section className="mb-8 grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <CalendarioEventos mes={mes} hoy={hoy} eventos={calendario.map(e => ({ id: e.id, nombre: e.nombre, fecha: fechaArgentina(e.fecha), estado: e.estado }))} />
              <div className="space-y-3">
                <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Próximo evento</p>
                  {proximoEvento ? <><Link href={`/eventos/${proximoEvento.id}`} className="mt-2 block text-lg font-semibold text-neutral-950 hover:text-accent-600">{proximoEvento.nombre} →</Link><p className="mt-1 text-sm text-neutral-500">{proximoEvento.cliente}</p><p className="mt-3 text-sm font-medium text-accent-600">{fechaFmt.format(proximoEvento.fecha)}</p></> : <p className="mt-3 text-sm text-neutral-500">Sin fechas próximas</p>}
                </div>
                {[
                  ["Por venir", eventosProximos, "Eventos desde hoy"],
                  ["En foco", eventosActivos, "Confirmados o en curso"],
                  ["Este mes", eventosMes, `${eventosBorrador} en borrador`],
                ].map(([label, valor, detalle]) => (
                  <div key={String(label)} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 shadow-sm">
                    <div><p className="text-xs font-semibold text-neutral-700">{label}</p><p className="mt-0.5 text-xs text-neutral-500">{detalle}</p></div>
                    <p className="text-2xl font-semibold tabular-nums text-neutral-950">{valor}</p>
                  </div>
                ))}
              </div>
            </section>

            {verPagos && (errorAgenda ? <p role="alert" className="mb-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{errorAgenda}</p> : <AgendaProveedores eventos={agenda} puedeEditar={Boolean(permisos?.cargaCompromisosProveedor)} puedePagar={Boolean(permisos?.registrarPagosProveedorMovimiento)} />)}

            <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-4 border-b border-neutral-100 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">Eventos recientes</h2>
                  <p className="mt-0.5 text-xs text-neutral-400">Últimos eventos por fecha y estado</p>
                </div>
                <Link href="/eventos" className="text-xs font-semibold text-neutral-500 hover:text-neutral-900">
                  Ver todos →
                </Link>
              </div>
              {eventosRecientes.length === 0 ? (
                <p className="px-5 py-16 text-center text-sm text-neutral-400">Todavía no hay eventos cargados.</p>
              ) : (
                <div className="grid gap-3 p-5 md:grid-cols-2">
                  {eventosRecientes.map((evento) => (
                    <Link
                      key={evento.id}
                      href={`/eventos/${evento.id}`}
                      className="group rounded-2xl border border-neutral-100 bg-neutral-50/60 p-4 transition hover:border-neutral-200 hover:bg-white hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-neutral-950">{evento.nombre}</p>
                          <p className="mt-1 truncate text-xs text-neutral-500">{evento.cliente}</p>
                        </div>
                        <EstadoEventoBadge estado={evento.estado} />
                      </div>
                      <div className="mt-4 flex items-end justify-between gap-4 border-t border-neutral-100 pt-3">
                        <div>
                          <p className="text-xs font-medium text-neutral-700">{fechaFmt.format(evento.fecha)}</p>
                          <p className="mt-0.5 text-[11px] text-neutral-400">
                            {evento.organizadora ?? (evento.tipo === "CORPORATIVO" ? "Corporativo" : "Particular")}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-neutral-400 transition group-hover:text-neutral-900">
                          Abrir →
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
