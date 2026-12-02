"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { AgendaEvento, SaldoProveedor } from "@/lib/agenda-proveedores";

const FILTROS = [
  { id: "pendientes", label: "Pendientes" },
  { id: "vencidos", label: "Vencidos" },
  { id: "semana", label: "Próximos 7 días" },
  { id: "sin-fecha", label: "Sin fecha" },
  { id: "todos", label: "Todos" },
] as const;

const MONEDAS = ["ARS", "USD"] as const;
const CERO = BigInt(0);
const POR_PAGINA = 12;
const COLS = "lg:grid-cols-[minmax(0,1.65fr)_minmax(0,0.9fr)_repeat(3,minmax(0,0.8fr))_6.5rem]";
const ordenarTexto = new Intl.Collator("es-AR", { sensitivity: "base", numeric: true });

type Filtro = typeof FILTROS[number]["id"];
type Moneda = typeof MONEDAS[number];
type FilaAgenda = { evento: AgendaEvento; saldo: SaldoProveedor };

function sumarImporte(acumulado: bigint | null, valor: string): bigint | null {
  // Los saldos del servidor son strings decimales con dos posiciones.
  if (acumulado === null || !/^-?\d+\.\d{2}$/.test(valor)) return null;
  return acumulado + BigInt(valor.replace(".", ""));
}

function importe(valor: bigint | null, moneda: Moneda): string {
  if (valor === null) return `Importe ${moneda} por revisar`;
  const negativo = valor < CERO;
  const cifras = (negativo ? -valor : valor).toString().padStart(3, "0");
  const entero = cifras.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negativo ? "−" : ""}${moneda === "USD" ? "US$" : "$"} ${entero},${cifras.slice(-2)}`;
}

function importeSaldo(valor: string, moneda: Moneda): string {
  return importe(sumarImporte(CERO, valor), moneda);
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-AR");
}

function fechaCorta(fecha: string) {
  return fecha.split("-").reverse().join("/");
}

function coincideFiltro(saldo: SaldoProveedor, filtro: Filtro): boolean {
  if (filtro === "todos") return true;
  if (saldo.pendiente === "0.00") return false;
  if (filtro === "pendientes") return true;
  if (filtro === "sin-fecha") return saldo.dias === null;
  if (saldo.dias === null) return false;
  return filtro === "vencidos" ? saldo.dias < 0 : saldo.dias >= 0 && saldo.dias <= 7;
}

function estadoFecha(saldo: SaldoProveedor) {
  if (saldo.pendiente === "0.00") return { texto: "Saldado", estilo: "text-emerald-700" };
  if (saldo.dias === null) return { texto: "Sin fecha", estilo: "text-neutral-600" };
  if (saldo.dias < 0) return { texto: "Vencido", estilo: "text-rose-700" };
  if (saldo.dias === 0) return { texto: "Vence hoy", estilo: "text-amber-800" };
  return { texto: "Por vencer", estilo: "text-neutral-600" };
}

function Numero({ etiqueta, valor, moneda, className, destacado = false, excedente }: {
  etiqueta: string; valor: string; moneda: Moneda; className: string; destacado?: boolean; excedente?: string;
}) {
  return (
    <div className={`min-w-0 lg:text-right ${className}`}>
      <span className="block text-xs text-neutral-600 lg:sr-only">{etiqueta}</span>
      <span className={`block tabular-nums [overflow-wrap:anywhere] ${destacado ? "font-semibold text-neutral-950" : "text-neutral-700"}`}>
        {importeSaldo(valor, moneda)}
      </span>
      {excedente && excedente !== "0.00" && (
        <span className="mt-0.5 block text-xs text-neutral-600 [overflow-wrap:anywhere]">
          Excedente {importeSaldo(excedente, moneda)}
        </span>
      )}
    </div>
  );
}

function CotizacionFila({ fila, puedeEditar, puedePagar }: {
  fila: FilaAgenda; puedeEditar: boolean; puedePagar: boolean;
}) {
  const { saldo, evento } = fila;
  const estado = estadoFecha(saldo);
  const esPendiente = saldo.pendiente !== "0.00";
  const paginaPagos = `/eventos/${evento.id}?s=pagos`;
  return (
    <li className={`grid min-w-0 grid-cols-2 items-start gap-x-4 gap-y-3 px-4 py-4 text-sm sm:px-5 ${COLS}`}>
      <div className="order-1 col-span-2 min-w-0 lg:order-none lg:col-span-1">
        <p className="font-semibold text-neutral-950 [overflow-wrap:anywhere]">{saldo.proveedor}</p>
        <p className="mt-0.5 text-xs text-neutral-600 [overflow-wrap:anywhere]">{saldo.concepto || saldo.rubro}</p>
        <Link href={`${paginaPagos}#cotizacion-${saldo.id}`} prefetch={false} className="mt-1 inline-block rounded text-xs font-medium text-accent-700 [overflow-wrap:anywhere] hover:underline">
          {evento.nombre}
          <span className="sr-only">, cotización de {saldo.proveedor}</span>
        </Link>
      </div>
      <div className="order-3 min-w-0 lg:order-none">
        <span className="block text-xs text-neutral-600 lg:sr-only">Vencimiento</span>
        {saldo.vencimiento && (
          <time dateTime={saldo.vencimiento} className="block tabular-nums text-neutral-800">
            {fechaCorta(saldo.vencimiento)}
          </time>
        )}
        <p className={`text-xs font-medium ${estado.estilo}`}>{estado.texto}</p>
        {puedeEditar && (
          <details className="mt-1.5">
            <summary className="w-fit cursor-pointer rounded text-xs font-medium text-accent-700 hover:underline">
              {saldo.vencimiento ? "Cambiar fecha" : "Fijar fecha"}
              <span className="sr-only"> de {saldo.proveedor}, {evento.nombre}</span>
            </summary>
            <div className="mt-2">
              <Vencimiento key={`${saldo.id}-${saldo.vencimiento}`} saldo={saldo} puedeEditar />
            </div>
          </details>
        )}
      </div>
      <Numero etiqueta="Acordado" valor={saldo.acordado} moneda={saldo.moneda} className="order-4 lg:order-none" />
      <Numero etiqueta="Pagado vinculado" valor={saldo.pagado} moneda={saldo.moneda} className="order-5 lg:order-none" excedente={saldo.excedente} />
      <Numero etiqueta="Pendiente" valor={saldo.pendiente} moneda={saldo.moneda} className="order-2 lg:order-none" destacado />
      {puedePagar && (
        <div className="order-6 col-span-2 lg:order-none lg:col-span-1 lg:text-right">
          {esPendiente && sumarImporte(CERO, saldo.pendiente) !== null && <Link
            href={`${paginaPagos}&compromiso=${saldo.id}#registrar-movimiento`}
            prefetch={false}
            className="inline-flex min-h-9 items-center rounded-md border border-neutral-200 px-2.5 text-xs font-semibold whitespace-nowrap text-accent-800 hover:bg-accent-50"
          >
            Registrar pago<span className="sr-only"> de {saldo.proveedor}, {evento.nombre}</span>
          </Link>}
        </div>
      )}
    </li>
  );
}

function PagosSinVincular({ eventos }: { eventos: AgendaEvento[] }) {
  const filas = eventos
    .map(evento => ({ evento, totales: evento.totales.filter(t => t.sinImputar !== "0.00") }))
    .filter(fila => fila.totales.length > 0)
    .sort((a, b) => ordenarTexto.compare(a.evento.nombre, b.evento.nombre));
  if (filas.length === 0) return null;

  const acumulado: Record<Moneda, bigint | null> = { ARS: CERO, USD: CERO };
  for (const fila of filas) {
    for (const total of fila.totales) acumulado[total.moneda] = sumarImporte(acumulado[total.moneda], total.sinImputar);
  }

  return (
    <details className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-sm">
      <summary className="cursor-pointer rounded font-semibold text-amber-950">
        Pagos sin vincular
        {MONEDAS.filter(moneda => acumulado[moneda] !== CERO).map(moneda => (
          <span key={moneda} className="ml-2 inline-block font-medium tabular-nums text-amber-950">
            {importe(acumulado[moneda], moneda)}
          </span>
        ))}
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-amber-950">
        Pagos registrados en todos los eventos que todavía no descuentan el saldo de una cotización. Abrí el historial del evento para revisarlos.
      </p>
      <ul className="mt-2 divide-y divide-amber-200">
        {filas.map(({ evento, totales }) => (
          <li key={evento.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-xs">
            <Link href={`/eventos/${evento.id}?s=pagos`} prefetch={false} className="rounded font-semibold text-amber-950 underline">
              {evento.nombre}
            </Link>
            <span className="tabular-nums text-amber-950">
              {totales.map(t => importeSaldo(t.sinImputar, t.moneda)).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function AgendaProveedores({ eventos, puedeEditar, puedePagar }: {
  eventos: AgendaEvento[]; puedeEditar: boolean; puedePagar: boolean;
}) {
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const termino = normalizar(busqueda).trim();
  const filas = eventos.flatMap(evento => evento.saldos
    .filter(saldo => coincideFiltro(saldo, filtro) && (
      !termino || normalizar(`${saldo.proveedor} ${evento.nombre} ${saldo.rubro} ${saldo.concepto ?? ""}`).includes(termino)
    ))
    .map(saldo => ({ evento, saldo })))
    .sort((a, b) => {
      const aSaldado = a.saldo.pendiente === "0.00";
      const bSaldado = b.saldo.pendiente === "0.00";
      return Number(aSaldado) - Number(bSaldado)
        || (a.saldo.dias ?? Number.MAX_SAFE_INTEGER) - (b.saldo.dias ?? Number.MAX_SAFE_INTEGER)
        || ordenarTexto.compare(a.saldo.proveedor, b.saldo.proveedor)
        || ordenarTexto.compare(a.evento.nombre, b.evento.nombre);
    });
  const saldos: Record<Moneda, bigint | null> = { ARS: CERO, USD: CERO };
  for (const { saldo } of filas) saldos[saldo.moneda] = sumarImporte(saldos[saldo.moneda], saldo.pendiente);
  const sinMoneda = eventos.reduce((n, evento) => n + evento.sinMoneda, 0);
  const ultimaPagina = Math.max(0, Math.ceil(filas.length / POR_PAGINA) - 1);
  const paginaVisible = Math.min(pagina, ultimaPagina);
  const desde = paginaVisible * POR_PAGINA;
  const visibles = filas.slice(desde, desde + POR_PAGINA);
  const textoCantidad = filas.length > POR_PAGINA
    ? `${desde + 1}–${desde + visibles.length} de ${filas.length} cotizaciones`
    : `${filas.length} ${filas.length === 1 ? "cotización" : "cotizaciones"}`;

  function elegirFiltro(nuevo: Filtro) {
    setFiltro(nuevo);
    setPagina(0);
  }

  return (
    <section id="pagos-proveedores" aria-labelledby="titulo-agenda-proveedores"
      className="scroll-mt-[calc(var(--app-header-h)+0.5rem)] overflow-hidden rounded-xl border border-neutral-200 bg-white lg:scroll-mt-4">
      <header className="px-4 py-4 sm:px-5">
        <h2 id="titulo-agenda-proveedores" className="text-lg font-semibold text-neutral-950">Pagos a proveedores</h2>
        <p className="mt-1 text-sm text-neutral-600">Revisá el saldo y la fecha límite de cada cotización.</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Estado del pago">
            {FILTROS.map(opcion => (
              <button key={opcion.id} type="button" aria-pressed={filtro === opcion.id}
                className={`chip min-h-9 px-2.5 ${filtro === opcion.id ? "is-active" : ""}`}
                onClick={() => elegirFiltro(opcion.id)}
              >
                {opcion.label}
              </button>
            ))}
          </div>
          <input
            type="search" aria-label="Buscar proveedor, evento o concepto"
            placeholder="Buscar proveedor, evento o concepto…"
            value={busqueda}
            onChange={e => { setBusqueda(e.target.value); setPagina(0); }}
            className="h-9 min-w-0 flex-1 basis-56 rounded-md border border-neutral-300 px-3 text-sm sm:ml-auto sm:max-w-xs"
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-lg bg-neutral-50 px-3.5 py-2.5">
          <p className="text-sm font-medium text-neutral-700">Saldo pendiente de la selección</p>
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {MONEDAS.map(moneda => (
              <div key={moneda} className="flex flex-wrap items-baseline gap-x-1.5">
                <dt className="text-xs font-medium text-neutral-600">{moneda}</dt>
                <dd className="font-semibold tabular-nums text-neutral-950">{importe(saldos[moneda], moneda)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-2.5 space-y-2">
          <PagosSinVincular eventos={eventos} />
          {sinMoneda > 0 && <p className="text-xs text-amber-900">Hay {sinMoneda} {sinMoneda === 1 ? "registro" : "registros"} con un medio de pago inválido fuera de los totales.</p>}
        </div>
      </header>

      {visibles.length > 0 ? (
        <>
          <div aria-hidden="true" className={`hidden items-center gap-x-4 border-y border-neutral-200 bg-neutral-50 px-5 py-2.5 text-xs font-semibold text-neutral-600 lg:grid ${COLS}`}>
            <span>Proveedor / evento</span><span>Vencimiento</span><span className="text-right">Acordado</span>
            <span className="text-right">Pagado vinculado</span><span className="text-right">Pendiente</span>
            <span className="text-center">{puedePagar ? "Acción" : ""}</span>
          </div>
          <ul aria-label="Cotizaciones a proveedores" className="divide-y divide-neutral-200 border-t border-neutral-200 lg:border-t-0">
            {visibles.map(fila => <CotizacionFila key={fila.saldo.id} fila={fila} puedeEditar={puedeEditar} puedePagar={puedePagar} />)}
          </ul>
          <footer className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-neutral-200 px-4 py-2 sm:px-5">
            <p role="status" className="text-xs text-neutral-600">{textoCantidad}</p>
            {ultimaPagina > 0 && <nav aria-label="Páginas de cotizaciones" className="flex gap-2">
              <button type="button" className="btn btn-sm btn-secondary" disabled={paginaVisible === 0}
                onClick={() => setPagina(paginaVisible - 1)}>Anterior</button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={paginaVisible === ultimaPagina}
                onClick={() => setPagina(paginaVisible + 1)}>Siguiente</button>
            </nav>}
          </footer>
        </>
      ) : (
        <p role="status" className="border-t border-neutral-200 px-5 py-7 text-center text-sm text-neutral-600">
          {termino || filtro !== "pendientes" ? "No hay cotizaciones para esa búsqueda o filtro." : "No hay cotizaciones pendientes."}
        </p>
      )}
    </section>
  );
}

export function Vencimiento({ saldo, puedeEditar }: { saldo: SaldoProveedor; puedeEditar: boolean }) {
  const router = useRouter();
  const [fecha, setFecha] = useState(saldo.vencimiento ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(`/api/pagos-proveedor/${saldo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fechaVencimiento: fecha || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "No se pudo guardar");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  if (!puedeEditar) return <p className="text-xs text-neutral-600">Fecha límite {saldo.vencimiento ? fechaCorta(saldo.vencimiento) : "sin definir"}</p>;
  return (
    <form onSubmit={guardar} className="flex flex-wrap items-center gap-2 text-xs">
      <label htmlFor={`venc-${saldo.id}`} className="text-neutral-600">Fecha límite</label>
      <input id={`venc-${saldo.id}`} type="date" min="2000-01-01" max="2100-12-31" value={fecha}
        onChange={e => setFecha(e.target.value)} className="w-full min-w-0 max-w-36 rounded border border-neutral-300 px-2 py-1" />
      {fecha !== (saldo.vencimiento ?? "") && <button disabled={guardando} className="rounded font-semibold text-accent-700 disabled:opacity-50">
        {guardando ? "Guardando…" : "Guardar"}
      </button>}
      {error && <p role="alert" className="w-full text-rose-700">{error}</p>}
    </form>
  );
}
