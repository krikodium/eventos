"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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
  presupuestoTotal: number | null;
  estado: string;
  tipo: string;
  fecha: string;
  movimientos: { ingresos: number; pagos: number; utileros: number };
};

function normalizar(v: string | null | undefined) {
  return v?.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim() ?? "";
}

const fmtMoney = (v: number | null) =>
  v && v > 0 ? `$ ${v.toLocaleString("es-AR", { maximumFractionDigits: 0 })}` : "—";

function diasHasta(fechaIso: string) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fechaIso);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round((target.getTime() - hoy.getTime()) / 86_400_000);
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
}: {
  eventos: EventoListado[];
  inicial: { q: string; estado: string; tipo: string };
  isAdmin: boolean;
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
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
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
        <div className="flex gap-2">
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
          <button type="button" onClick={limpiar} className="font-medium text-accent-700 hover:underline">
            Limpiar filtros
          </button>
        )}
      </div>

      {filtrados.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_130px_minmax(0,1fr)_150px] gap-4 border-b border-neutral-200 bg-neutral-50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 lg:grid">
            <span>Evento</span>
            <span>Fecha</span>
            <span>Estado</span>
            <span className="text-right">Presupuesto</span>
            <span className="text-right">Movimientos</span>
          </div>
          <ul className="divide-y divide-neutral-100">
            {filtrados.map((e) => {
              const ubicacion = [e.localidad, e.provincia].filter(Boolean).join(", ");
              const actividad = e.movimientos.ingresos + e.movimientos.pagos + e.movimientos.utileros;
              return (
                <li key={e.id} className="group relative">
                  <Link
                    href={`/eventos/${e.id}`}
                    className="grid gap-x-4 gap-y-1.5 px-5 py-3.5 transition-colors hover:bg-neutral-50 focus-visible:bg-accent-50 focus-visible:outline-none lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_130px_minmax(0,1fr)_150px] lg:items-center"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-neutral-950">
                        <Resaltado texto={e.nombre} q={q} />
                      </span>
                      <span className="block truncate text-[12.5px] text-neutral-500">
                        <Resaltado texto={e.cliente} q={q} />
                        {e.organizadora && (
                          <>
                            {" · Org. "}
                            <Resaltado texto={e.organizadora} q={q} />
                          </>
                        )}
                        {ubicacion && <> · <Resaltado texto={ubicacion} q={q} /></>}
                      </span>
                    </span>
                    <span className="text-[13px] tabular-nums text-neutral-700" suppressHydrationWarning>
                      {new Date(e.fecha).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                      <span className="ml-2 text-[11.5px] text-neutral-400 lg:ml-0 lg:block">{diasHasta(e.fecha)}</span>
                    </span>
                    <span>
                      <EstadoEventoBadge estado={e.estado} dot />
                    </span>
                    <span className="text-[13px] font-medium tabular-nums text-neutral-800 lg:text-right">
                      {fmtMoney(e.presupuestoTotal)}
                      {e.presupuestoNro && (
                        <span className="ml-2 text-[11.5px] font-normal text-neutral-400 lg:ml-0 lg:block">
                          N° <Resaltado texto={e.presupuestoNro} q={q} />
                        </span>
                      )}
                    </span>
                    <span className="text-[12px] text-neutral-500 lg:text-right">
                      {actividad === 0 ? (
                        <span className="text-amber-700">Sin movimientos</span>
                      ) : (
                        <>
                          {e.movimientos.ingresos} cobros · {e.movimientos.pagos} pagos
                        </>
                      )}
                    </span>
                  </Link>
                  {isAdmin && (
                    <Link
                      href={`/eventos/${e.id}/editar`}
                      className="absolute right-4 top-3 rounded-md px-2 py-1 text-[12px] font-medium text-neutral-400 opacity-0 transition hover:bg-white hover:text-neutral-900 focus-visible:opacity-100 group-hover:opacity-100 lg:top-1/2 lg:-translate-y-1/2 lg:bg-neutral-50"
                    >
                      Editar
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center">
          <h3 className="text-sm font-semibold text-neutral-900">
            {filtrosActivos ? "Ningún evento coincide" : "Todavía no hay eventos cargados"}
          </h3>
          <p className="mt-1 text-sm text-neutral-500">
            {filtrosActivos
              ? "Probá con otra palabra o quitá algún filtro."
              : "Creá el primer evento para empezar a registrar cobros, pagos y utileros."}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {filtrosActivos && (
              <button type="button" onClick={limpiar} className="btn btn-secondary btn-sm">
                Limpiar filtros
              </button>
            )}
            {isAdmin && !filtrosActivos && (
              <Link href="/eventos/nuevo" className="btn btn-primary btn-sm">
                Nuevo evento
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
