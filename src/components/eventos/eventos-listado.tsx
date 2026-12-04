"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImportesPorMoneda } from "@/components/dashboard/importes-por-moneda";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { TotalesDTO } from "@/lib/presupuestos/totales";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { ESTADO_EVENTO, TIPO_EVENTO } from "@/lib/estados";

/**
 * Listado de eventos con filtrado en vivo.
 *
 * Los eventos ya vienen todos del servidor, así que filtrar en el cliente es
 * instantáneo: no hace falta "Aplicar" ni un viaje al servidor por tecla.
 * Los filtros se reflejan en la URL para poder compartir o volver atrás.
 */

export type EventoListado = {
  id: string;
  nombre: string;
  cliente: string;
  organizadora: string | null;
  provincia: string | null;
  localidad: string | null;
  presupuestoNro: string | null;
  presupuesto: { totales: TotalesDTO; pendienteConversion: boolean } | null;
  estado: string;
  tipo: string;
  fecha: string;
  movimientos: { ingresos: number; pagos: number; utileros: number };
};

function normalizar(v: string | null | undefined) {
  return v?.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim() ?? "";
}

const fechaFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
});

function diasHasta(fecha: string, hoy: string) {
  const diff = (Date.parse(fecha) - Date.parse(hoy)) / 86_400_000;
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  if (diff > 1) return `En ${diff} días`;
  if (diff === -1) return "Ayer";
  return `Hace ${Math.abs(diff)} días`;
}

/** Resalta las coincidencias de la búsqueda sin depender de tildes. */
function Resaltado({ texto, q }: { texto: string; q: string }) {
  const nq = normalizar(q);
  if (!nq) return <>{texto}</>;
  const nt = normalizar(texto);
  const i = nt.indexOf(nq);
  if (i < 0) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <mark className="rounded-sm bg-accent-100 px-0.5 text-accent-900">{texto.slice(i, i + nq.length)}</mark>
      {texto.slice(i + nq.length)}
    </>
  );
}

export function EventosListado({
  eventos,
  inicial,
  isAdmin,
  hoy,
  verMontosPresupuesto,
}: {
  eventos: EventoListado[];
  inicial: { q: string; estado: string; tipo: string };
  isAdmin: boolean;
  hoy: string;
  verMontosPresupuesto: boolean;
}) {
  const router = useRouter();
  const buscador = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(inicial.q);
  const [estado, setEstado] = useState(inicial.estado);
  const [tipo, setTipo] = useState(inicial.tipo);

  const filtrados = useMemo(() => {
    const nq = normalizar(q);
    return eventos.filter((e) => {
      if (estado && e.estado !== estado) return false;
      if (tipo && e.tipo !== tipo) return false;
      if (!nq) return true;
      return [e.nombre, e.cliente, e.organizadora, e.provincia, e.localidad, e.presupuestoNro].some((v) =>
        normalizar(v).includes(nq)
      );
    });
  }, [eventos, q, estado, tipo]);

  // La URL acompaña sin navegar: replaceState no dispara un render del servidor.
  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (estado) params.set("estado", estado);
    if (tipo) params.set("tipo", tipo);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/eventos?${qs}` : "/eventos");
  }, [q, estado, tipo]);

  // "/" enfoca el buscador desde cualquier parte de la página.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      buscador.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const filtrosActivos = Boolean(q.trim() || estado || tipo);

  function limpiar() {
    setQ("");
    setEstado("");
    setTipo("");
    buscador.current?.focus();
  }

  return (
    <section aria-labelledby="eventos-titulo">
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <svg
            aria-hidden
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
          >
            <path d="m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" />
          </svg>
          <input
            ref={buscador}
            type="search"
            aria-label="Buscar eventos"
            placeholder="Buscar por evento, cliente, organizadora, localidad o N° de presupuesto"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // Enter abre el evento cuando la búsqueda deja uno solo.
              if (e.key === "Enter" && filtrados.length === 1) router.push(`/eventos/${filtrados[0].id}`);
              if (e.key === "Escape" && q) {
                e.preventDefault();
                setQ("");
              }
            }}
            className="pl-10 pr-12"
          />
          {!q && (
            <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden>
              /
            </kbd>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:flex">
          <select aria-label="Filtrar por estado" value={estado} onChange={(e) => setEstado(e.target.value)} className="lg:w-48">
            <option value="">Todos los estados</option>
            {Object.entries(ESTADO_EVENTO).map(([v, { label }]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Filtrar por tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="lg:w-44">
            <option value="">Todos los tipos</option>
            {Object.entries(TIPO_EVENTO).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between gap-3 px-1 text-[12px] text-neutral-500">
        <p id="eventos-titulo" aria-live="polite">
          {filtrosActivos
            ? `${filtrados.length} de ${eventos.length} eventos`
            : `${eventos.length} eventos · más recientes primero`}
        </p>
        {filtrosActivos && (
          <Button variant="ghost" onClick={limpiar}>
            Limpiar filtros
          </Button>
        )}
      </div>

      <div className="surface">
        {filtrados.length > 0 ? (
          <ul className="divide-y divide-border-subtle">
            {filtrados.map((evento) => {
              const ubicacion = [evento.localidad, evento.provincia].filter(Boolean).join(", ");
              const actividad = evento.movimientos.ingresos + evento.movimientos.pagos + evento.movimientos.utileros;
              const enlace = `/eventos/${evento.id}`;
              return (
                <li key={evento.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 px-4 py-2 sm:px-5">
                  <Link href={enlace} className="grid min-h-11 min-w-0 gap-x-3 gap-y-2 rounded-md py-2 hover:bg-neutral-50 focus-visible:-outline-offset-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-neutral-950 [overflow-wrap:anywhere]">
                        <Resaltado texto={evento.nombre} q={q} />
                      </span>
                      <span className="block text-xs text-neutral-500 [overflow-wrap:anywhere]">
                        <Resaltado texto={evento.cliente} q={q} />
                        {evento.organizadora && <> · Org. <Resaltado texto={evento.organizadora} q={q} /></>}
                        {ubicacion && <> · <Resaltado texto={ubicacion} q={q} /></>}
                      </span>
                    </span>
                    <span className="text-sm text-neutral-700">
                      <time dateTime={evento.fecha}>{fechaFmt.format(new Date(evento.fecha))}</time>
                      <span className="ml-2 text-xs text-neutral-500 lg:ml-0 lg:block">{diasHasta(evento.fecha, hoy)}</span>
                    </span>
                    <span><EstadoEventoBadge estado={evento.estado} dot /></span>
                    <span className="min-w-0 text-xs text-neutral-500">
                      {verMontosPresupuesto && <span className="block">Presupuesto</span>}
                      {verMontosPresupuesto && <span className="block text-sm font-medium text-neutral-800">
                        {evento.presupuesto?.pendienteConversion ? "Pendiente de conversión" : evento.presupuesto
                          ? <ImportesPorMoneda importes={evento.presupuesto.totales} /> : "—"}
                      </span>}
                      {evento.presupuestoNro && <span className="[overflow-wrap:anywhere]">
                        N.º <Resaltado texto={evento.presupuestoNro} q={q} />
                      </span>}
                    </span>
                    <span className="text-xs text-neutral-500">
                      {actividad === 0 ? "Sin movimientos" : `${evento.movimientos.ingresos} cobros · ${evento.movimientos.pagos} pagos`}
                    </span>
                  </Link>
                  {isAdmin && <ActionMenu
                    label={`Acciones de ${evento.nombre}`}
                    triggerClassName="icon-btn icon-btn-md self-center"
                    items={[{ label: "Ver detalle", href: enlace }, { label: "Editar", href: `${enlace}/editar` }]}
                  />}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={filtrosActivos ? "Ningún evento coincide" : "Todavía no hay eventos cargados"}
            description={filtrosActivos ? "Probá con otra palabra o quitá algún filtro." : undefined}
            actions={filtrosActivos
              ? <Button variant="secondary" onClick={limpiar}>Limpiar filtros</Button>
              : isAdmin && <Button href="/eventos/nuevo">Nuevo evento</Button>}
          />
        )}
      </div>
    </section>
  );
}
