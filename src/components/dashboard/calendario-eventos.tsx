"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { Segmented } from "@/components/ui/segmented";
import { AgregarAccionAgenda, FilaAgendaProgramada, type TareaAgendaProgramada } from "./acciones-agenda";

export type { TareaAgendaProgramada } from "./acciones-agenda";

export type EventoCalendario = {
  id: string;
  nombre: string;
  cliente: string;
  fecha: string;
  estado: string;
};

export type TareaCalendario = {
  eventoId: string;
  nombreEvento: string;
  tipo: string;
  nombre: string;
  fecha: string | null;
  cantidad: number;
};

type DiaAgenda = { eventos: EventoCalendario[]; tareas: TareaCalendario[]; programadas: TareaAgendaProgramada[] };
type FiltroAgenda = "todas" | "eventos" | "tareas";

const diasSemana = [
  ["Lun", "Lunes"], ["Mar", "Martes"], ["Mié", "Miércoles"], ["Jue", "Jueves"],
  ["Vie", "Viernes"], ["Sáb", "Sábado"], ["Dom", "Domingo"],
];

const filtros: Array<{ value: FiltroAgenda; label: string }> = [
  { value: "todas", label: "Todo" },
  { value: "eventos", label: "Eventos" },
  { value: "tareas", label: "Tareas" },
];

const formatoMes = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });
const formatoDia = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const diaVacio: DiaAgenda = { eventos: [], tareas: [], programadas: [] };

function fechaDeCalendario(fecha: string) {
  return new Date(`${fecha}T12:00:00Z`);
}

function agruparAgenda(eventos: EventoCalendario[], tareas: TareaCalendario[], programadas: TareaAgendaProgramada[]) {
  const dias = new Map<string, DiaAgenda>();
  const sinFecha: TareaCalendario[] = [];

  function obtenerDia(fecha: string) {
    const existente = dias.get(fecha);
    if (existente) return existente;
    const dia: DiaAgenda = { eventos: [], tareas: [], programadas: [] };
    dias.set(fecha, dia);
    return dia;
  }

  for (const evento of eventos) {
    obtenerDia(evento.fecha).eventos.push(evento);
  }
  for (const tarea of tareas) {
    if (tarea.fecha === null) {
      sinFecha.push(tarea);
      continue;
    }
    obtenerDia(tarea.fecha).tareas.push(tarea);
  }
  for (const tarea of programadas) {
    obtenerDia(tarea.fecha).programadas.push(tarea);
  }

  return { dias, sinFecha };
}

function Flecha({ anterior = false }: { anterior?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={anterior ? "m12.5 5-5 5 5 5" : "m7.5 5 5 5-5 5"} />
    </svg>
  );
}

function ListaAgenda({ eventos, tareas, programadas }: DiaAgenda) {
  return (
            <ul className="divide-y divide-neutral-100">
      {eventos.map((evento) => (
        <li key={evento.id}>
          <Link href={`/eventos/${evento.id}`} className="group flex min-h-14 items-start gap-3 rounded-md px-1 py-3 hover:bg-accent-50/70">
            <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-accent-600" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold text-neutral-950 group-hover:text-accent-800">{evento.nombre}</span>
              <span className="mt-0.5 block break-words text-xs text-neutral-600">{evento.cliente}</span>
            </span>
            <EstadoEventoBadge estado={evento.estado} />
          </Link>
        </li>
      ))}
      {tareas.map((tarea) => (
        <li key={`${tarea.eventoId}-${tarea.tipo}`}>
          <Link href={`/eventos/${tarea.eventoId}?s=utileros`} className="group flex min-h-14 items-start gap-3 rounded-md px-1 py-3 hover:bg-neutral-100/70">
            <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-sm bg-neutral-600" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold text-neutral-950 group-hover:text-accent-800">{tarea.nombre}</span>
              <span className="mt-0.5 block break-words text-xs text-neutral-600">{tarea.nombreEvento}</span>
            </span>
            <span className="shrink-0 text-xs font-medium text-neutral-600">
              {tarea.cantidad} {tarea.cantidad === 1 ? "asignación" : "asignaciones"}
            </span>
          </Link>
        </li>
      ))}
      {programadas.map((tarea) => <FilaAgendaProgramada key={`${tarea.tipo}-${tarea.id}`} tarea={tarea} />)}
    </ul>
  );
}

export function CalendarioEventos({ mes, hoy, eventos, eventosParaAgenda, errorEventosParaAgenda, tareas, tareasProgramadas, puedeVerTareas, puedeCrearTarea, puedeProgramarPago, errorTareas, errorTareasProgramadas = false }: {
  mes: string;
  hoy: string;
  eventos: EventoCalendario[];
  eventosParaAgenda: { id: string; nombre: string }[];
  errorEventosParaAgenda: boolean;
  tareas: TareaCalendario[];
  tareasProgramadas: TareaAgendaProgramada[];
  puedeVerTareas: boolean;
  puedeCrearTarea: boolean;
  puedeProgramarPago: boolean;
  errorTareas: boolean;
  errorTareasProgramadas?: boolean;
}) {
  const router = useRouter();
  const inicio = fechaDeCalendario(`${mes}-01`);
  const anio = inicio.getUTCFullYear();
  const indiceMes = inicio.getUTCMonth();
  const cantidadDias = new Date(Date.UTC(anio, indiceMes + 1, 0)).getUTCDate();
  const espacios = (inicio.getUTCDay() + 6) % 7;
  const sem = Math.ceil((espacios + cantidadDias) / 7);
  const mesActual = hoy.slice(0, 7);
  const { dias, sinFecha } = useMemo(() => agruparAgenda(eventos, puedeVerTareas ? tareas : [], tareasProgramadas), [eventos, tareas, tareasProgramadas, puedeVerTareas]);
  const fechasConActividad = [...dias.keys()].sort();
  const [fechaElegida, setFechaElegida] = useState<string | null>(null);
  const [mesEnLista, setMesEnLista] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroAgenda>("todas");
  const [fechaGuardada, setFechaGuardada] = useState<string | null>(null);
  const botones = useRef(new Map<string, HTMLButtonElement>());
  const fechaInicial = mes === mesActual ? hoy : fechasConActividad[0] ?? `${mes}-01`;
  const seleccion = fechaElegida?.startsWith(mes) ? fechaElegida : fechaInicial;
  const verMes = mesEnLista === mes;

  const anterior = new Date(Date.UTC(anio, indiceMes - 1, 1, 12)).toISOString().slice(0, 7);
  const siguiente = new Date(Date.UTC(anio, indiceMes + 1, 1, 12)).toISOString().slice(0, 7);
  const hrefMes = (mesDestino: string) => `/?mes=${mesDestino}`;

  function elegirDia(fecha: string) {
    setFechaElegida(fecha);
    setMesEnLista(null);
  }

  function mostrarAccionGuardada(fecha: string) {
    if (fecha.startsWith(mes)) elegirDia(fecha);
    if (filtro === "eventos") setFiltro("todas");
    setFechaGuardada(fecha);
    router.refresh();
  }

  function navegarDias(event: KeyboardEvent<HTMLButtonElement>, dia: number) {
    const indiceSemana = (espacios + dia - 1) % 7;
    const destinos: Record<string, number> = {
      ArrowLeft: dia - 1,
      ArrowRight: dia + 1,
      ArrowUp: dia - 7,
      ArrowDown: dia + 7,
      Home: dia - indiceSemana,
      End: dia + 6 - indiceSemana,
    };
    const destino = destinos[event.key];
    if (destino === undefined) return;
    event.preventDefault();
    const nuevoDia = Math.max(1, Math.min(destino, cantidadDias));
    const fecha = `${mes}-${String(nuevoDia).padStart(2, "0")}`;
    elegirDia(fecha);
    botones.current.get(fecha)?.focus();
  }

  const puedeAgregar = puedeCrearTarea || puedeProgramarPago;
  const tieneAgenda = puedeVerTareas || puedeAgregar || tareasProgramadas.length > 0;
  const filtroActivo = tieneAgenda ? filtro : "todas";
  const mostrarEventos = filtroActivo !== "tareas";
  const mostrarTareas = tieneAgenda && filtroActivo !== "eventos";
  const visibles = (verMes ? fechasConActividad : [seleccion]).flatMap((fecha) => {
    const dia = dias.get(fecha) ?? diaVacio;
    const eventos = mostrarEventos ? dia.eventos : [];
    const tareas = mostrarTareas ? dia.tareas : [];
    const programadas = mostrarTareas ? dia.programadas : [];
    return eventos.length || tareas.length || programadas.length ? [{ fecha, eventos, tareas, programadas }] : [];
  });
  const haySinFecha = mostrarTareas && sinFecha.length > 0;

  return (
    <section aria-labelledby="titulo-calendario">
      <h2 id="titulo-calendario" className="mb-3 text-lg font-semibold text-neutral-950">Calendario</h2>
      <div className="surface min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-4 py-4 sm:px-5">
        <div>
          <p className="text-base font-semibold text-neutral-950 first-letter:uppercase" aria-live="polite">{formatoMes.format(inicio)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <nav className="flex items-center gap-1.5" aria-label="Elegir mes">
            {anterior >= "2000-01" && (
              <Button variant="secondary" aria-label="Mes anterior" href={hrefMes(anterior)} prefetch={false} scroll={false} className="w-11 px-0">
                <Flecha anterior />
              </Button>
            )}
            {mes === mesActual ? (
              <Button variant="secondary" onClick={() => elegirDia(hoy)}>Hoy</Button>
            ) : (
              <Button variant="secondary" aria-label="Volver al día de hoy" href={hrefMes(mesActual)} prefetch={false} scroll={false}>Hoy</Button>
            )}
            {siguiente <= "2100-12" && (
              <Button variant="secondary" aria-label="Mes siguiente" href={hrefMes(siguiente)} prefetch={false} scroll={false} className="w-11 px-0">
                <Flecha />
              </Button>
            )}
          </nav>
          {puedeAgregar && (
            <AgregarAccionAgenda fechaInicial={seleccion} eventos={eventosParaAgenda} errorEventos={errorEventosParaAgenda} puedeCrearTarea={puedeCrearTarea} puedeProgramarPago={puedeProgramarPago} onGuardada={mostrarAccionGuardada} />
          )}
        </div>
      </header>

      <div className="grid min-w-0 items-start lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 px-1 py-4 sm:px-5">
          <p id="atajos-calendario" className="sr-only">Usá las flechas para recorrer los días. Inicio y Fin van al principio y al final de la semana.</p>
          <table className="w-full table-fixed border-separate border-spacing-0" aria-labelledby="titulo-calendario" aria-describedby="atajos-calendario">
            <thead>
              <tr>
                {diasSemana.map(([corto, largo]) => (
                  <th key={corto} scope="col" className="pb-2 text-center text-xs font-medium text-neutral-600 lg:text-left lg:pl-2">
                    <abbr title={largo} className="no-underline">{corto}</abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: sem }, (_, semana) => (
                <tr key={semana}>
                  {diasSemana.map(([corto], indice) => {
                    const dia = semana * 7 + indice - espacios + 1;
                    if (dia < 1 || dia > cantidadDias) return <td key={corto} className="border-t border-neutral-100 bg-neutral-50/80" />;
                    const fecha = `${mes}-${String(dia).padStart(2, "0")}`;
                    const { eventos, tareas, programadas } = dias.get(fecha) ?? diaVacio;
                    const eventosVisibles = mostrarEventos ? eventos : [];
                    const tareasVisibles = mostrarTareas ? tareas : [];
                    const programadasVisibles = mostrarTareas ? programadas : [];
                    const hayActividad = Boolean(eventosVisibles.length || tareasVisibles.length || programadasVisibles.length);
                    const activo = !verMes && seleccion === fecha;
                    const esHoy = fecha === hoy;
                    const etiquetas = [formatoDia.format(fechaDeCalendario(fecha))];
                    if (eventosVisibles.length) etiquetas.push(`${eventosVisibles.length} ${eventosVisibles.length === 1 ? "evento" : "eventos"}`);
                    if (tareasVisibles.length) etiquetas.push(`${tareasVisibles.length} ${tareasVisibles.length === 1 ? "tarea de utileros" : "tareas de utileros"}`);
                    if (programadasVisibles.length) etiquetas.push(`${programadasVisibles.length} ${programadasVisibles.length === 1 ? "actividad" : "actividades"} de agenda`);

                    return (
                      <td key={corto} className="border-t border-neutral-100 p-px align-top">
                        <button
                          type="button"
                          ref={(boton) => {
                            if (boton) botones.current.set(fecha, boton);
                            else botones.current.delete(fecha);
                          }}
                          aria-label={etiquetas.join(", ")}
                          aria-current={esHoy ? "date" : undefined}
                          aria-pressed={activo}
                          aria-controls="agenda-calendario"
                          tabIndex={seleccion === fecha ? 0 : -1}
                          onClick={() => elegirDia(fecha)}
                          onKeyDown={(event) => navegarDias(event, dia)}
                          className={`flex min-h-11 w-full min-w-0 flex-col items-center gap-0.5 rounded-md p-1 text-left hover:bg-accent-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 lg:min-h-[4.25rem] lg:items-start lg:px-2 lg:py-1.5 ${activo ? "bg-accent-100 ring-1 ring-inset ring-accent-300" : ""}`}
                        >
                          <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${esHoy ? "bg-accent-700 font-semibold text-white" : "font-medium text-neutral-800"}`}>
                            {dia}
                          </span>
                          <span aria-hidden="true" className="flex min-h-2 items-center sm:hidden">
                            {hayActividad && <span className="size-1.5 rounded-full bg-neutral-600" />}
                          </span>
                          <span aria-hidden="true" className="hidden min-h-2 items-center gap-1.5 sm:flex lg:hidden">
                            {eventosVisibles.length > 0 && <span className="size-1.5 rounded-full bg-accent-700" />}
                            {tareasVisibles.length > 0 && <span className="size-1.5 rounded-sm bg-neutral-600" />}
                            {programadasVisibles.length > 0 && <span className="size-1.5 rounded-sm border border-accent-700" />}
                          </span>
                          <span aria-hidden="true" className="hidden w-full min-w-0 lg:block">
                            {eventosVisibles[0] && (
                              <span className="block truncate text-[11px] font-semibold text-accent-800" title={eventosVisibles[0].nombre}>
                                {eventosVisibles.length > 1 ? `${eventosVisibles.length} eventos` : eventosVisibles[0].nombre}
                              </span>
                            )}
                            {tareasVisibles.length > 0 && <span className="block truncate text-[11px] font-medium text-neutral-600">{tareasVisibles.length} {tareasVisibles.length === 1 ? "tarea" : "tareas"}</span>}
                            {programadasVisibles.length > 0 && <span className="block truncate text-[11px] font-medium text-accent-800">Agenda · {programadasVisibles.length}</span>}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 border-t border-border-subtle pt-3 text-xs text-neutral-600 sm:flex">
            <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-full bg-accent-700" />Eventos</span>
            {puedeVerTareas && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-sm bg-neutral-600" />Tareas de utileros</span>}
            {(puedeAgregar || tareasProgramadas.length > 0) && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-sm border border-accent-700" />Agenda</span>}
          </div>
        </div>

        <aside id="agenda-calendario" aria-labelledby="titulo-agenda-calendario" className="min-w-0 self-stretch rounded-b-xl border-t border-neutral-100 bg-neutral-50/70 px-4 py-4 sm:px-5 lg:rounded-bl-none lg:border-t-0 lg:border-l">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <h3 id="titulo-agenda-calendario" className="text-sm font-semibold text-neutral-950 first-letter:uppercase" aria-live="polite">
              {verMes ? "Agenda del mes" : formatoDia.format(fechaDeCalendario(seleccion))}
            </h3>
            <button type="button" className="min-h-11 rounded px-1 text-xs font-semibold text-accent-800 hover:underline focus-visible:outline-2 focus-visible:outline-accent-600" onClick={() => setMesEnLista(verMes ? null : mes)}>
              {verMes ? "Volver al día" : "Ver mes completo"}
            </button>
          </div>
          {tieneAgenda && <Segmented options={filtros} value={filtroActivo} onChange={setFiltro} ariaLabel="Filtrar contenido de la agenda" />}
          {errorTareas && <Alert tone="danger" className="mt-3">Las tareas de utileros no se pudieron cargar.</Alert>}
          {errorTareasProgramadas && <Alert tone="danger" className="mt-3">No se pudieron cargar las actividades programadas.</Alert>}
          {fechaGuardada && (
            <p role="status" className="mt-3 text-xs font-medium text-neutral-700">
              {`Agregado para el ${formatoDia.format(fechaDeCalendario(fechaGuardada))}.`}
              {!fechaGuardada.startsWith(mes) && <Link href={hrefMes(fechaGuardada.slice(0, 7))} prefetch={false} scroll={false} onClick={() => elegirDia(fechaGuardada)} className="ml-1.5 text-accent-800 underline">Ver fecha</Link>}
            </p>
          )}

          <div className="mt-3 lg:max-h-[28rem] lg:overflow-y-auto">
            {visibles.length === 0 && (!verMes || !haySinFecha) && (
              <EmptyState compact title={verMes ? "Sin actividad en el mes" : "Sin actividad en el día"} />
            )}
            {visibles.map(({ fecha, eventos, tareas, programadas }) => (
              <div key={fecha} className="mb-3 last:mb-0">
                {verMes && <h4 className="border-b border-neutral-200 py-2 text-xs font-semibold text-neutral-700 first-letter:uppercase">{formatoDia.format(fechaDeCalendario(fecha))}</h4>}
                <ListaAgenda eventos={eventos} tareas={tareas} programadas={programadas} />
              </div>
            ))}
            {verMes && haySinFecha && (
              <div className="mt-3">
                <h4 className="border-b border-neutral-200 py-2 text-xs font-semibold text-neutral-700">Tareas sin fecha</h4>
                <ListaAgenda eventos={[]} tareas={sinFecha} programadas={[]} />
              </div>
            )}
          </div>

          {!verMes && haySinFecha && (
            <button type="button" className="mt-2 min-h-11 rounded px-1 text-left text-xs font-semibold text-accent-800 hover:underline focus-visible:outline-2 focus-visible:outline-accent-600" onClick={() => { setFiltro("tareas"); setMesEnLista(mes); }}>
              Ver tareas sin fecha ({sinFecha.length})
            </button>
          )}
          {mostrarTareas && puedeVerTareas && tareas.length > sinFecha.length && (
            <p className="mt-3 text-xs leading-relaxed text-neutral-600">Las fechas de las tareas se estiman a partir de la planilla de cada evento.</p>
          )}
        </aside>
      </div>
      </div>
    </section>
  );
}
