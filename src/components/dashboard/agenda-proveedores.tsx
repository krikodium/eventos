"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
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

function CotizacionFila({ fila, puedeEditar, puedePagar }: {
  fila: FilaAgenda; puedeEditar: boolean; puedePagar: boolean;
}) {
  const { saldo, evento } = fila;
  const estado = estadoFecha(saldo);
  const paginaPagos = `/eventos/${evento.id}?s=pagos`;
  const puedeRegistrar = puedePagar && saldo.pendiente !== "0.00" && sumarImporte(CERO, saldo.pendiente) !== null;
  const importes = [
    { label: "Acordado", monto: saldo.acordado },
    { label: "Pagado vinculado", monto: saldo.pagado },
    { label: "Pendiente", monto: saldo.pendiente },
  ];

  return (
    <li className="grid min-w-0 items-start gap-x-5 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-neutral-950 [overflow-wrap:anywhere]">{saldo.proveedor}</p>
        <p className="text-xs text-neutral-600 [overflow-wrap:anywhere]">{saldo.concepto || saldo.rubro}</p>
        <Button href={`${paginaPagos}#cotizacion-${saldo.id}`} prefetch={false} variant="ghost"
          className="mt-1 max-w-full px-0 text-left">
          <span className="whitespace-normal [overflow-wrap:anywhere]">{evento.nombre}</span>
          <span className="sr-only">, cotización de {saldo.proveedor}</span>
        </Button>
      </div>
      <dl className="min-w-0 divide-y divide-border-subtle border-t border-border-subtle text-sm lg:border-t-0">
        {importes.map(({ label, monto }) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2 py-2 first:lg:pt-0">
            <dt className="text-neutral-600">{label}</dt>
            <dd className={`text-right tabular-nums [overflow-wrap:anywhere] ${label === "Pendiente" ? "font-semibold text-neutral-950" : "text-neutral-700"}`}>
              {importeSaldo(monto, saldo.moneda)}
              {label === "Pagado vinculado" && saldo.excedente !== "0.00" && <span className="block text-xs text-neutral-600">
                Excedente {importeSaldo(saldo.excedente, saldo.moneda)}
              </span>}
            </dd>
          </div>
        ))}
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2 py-2">
          <dt className="text-neutral-600">Vencimiento</dt>
          <dd className="text-right">
            {saldo.vencimiento && <time dateTime={saldo.vencimiento} className="block tabular-nums text-neutral-800">
              {fechaCorta(saldo.vencimiento)}
            </time>}
            <span className={`text-xs font-medium ${estado.estilo}`}>{estado.texto}</span>
          </dd>
        </div>
      </dl>
      {(puedeEditar || puedeRegistrar) && <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 lg:col-start-2">
        {puedeEditar && (
          <details className="min-w-0">
            <summary className="min-h-11 w-fit cursor-pointer rounded px-1 py-3 text-sm font-medium text-accent-700 hover:underline">
              {saldo.vencimiento ? "Cambiar fecha" : "Fijar fecha"}
              <span className="sr-only"> de {saldo.proveedor}, {evento.nombre}</span>
            </summary>
            <Vencimiento key={`${saldo.id}-${saldo.vencimiento}`} saldo={saldo} puedeEditar />
          </details>
        )}
        {puedeRegistrar && (
          <Button href={`${paginaPagos}&compromiso=${saldo.id}#registrar-movimiento`} prefetch={false} variant="secondary" className="ml-auto">
            Registrar pago<span className="sr-only"> de {saldo.proveedor}, {evento.nombre}</span>
          </Button>
        )}
      </div>}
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
    <details className="border-t border-border-subtle text-sm">
      <summary className="min-h-11 cursor-pointer rounded py-3 font-semibold text-neutral-800">
        Pagos sin vincular
        {MONEDAS.filter(moneda => acumulado[moneda] !== CERO).map(moneda => (
          <span key={moneda} className="ml-2 inline-block font-medium tabular-nums text-neutral-700">
            {importe(acumulado[moneda], moneda)}
          </span>
        ))}
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-neutral-700">
        Pagos registrados en los eventos de la agenda que todavía no descuentan el saldo de una cotización. Abrí el historial del evento para revisarlos.
      </p>
      <ul className="mt-2 divide-y divide-border-subtle">
        {filas.map(({ evento, totales }) => (
          <li key={evento.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-xs">
            <Link href={`/eventos/${evento.id}?s=pagos`} prefetch={false} className="rounded font-semibold text-neutral-700 underline">
              {evento.nombre}
            </Link>
            <span className="tabular-nums text-neutral-700">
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
    <section id="pagos-proveedores" className="scroll-mt-[calc(var(--app-header-h)+1rem)]">
      <SectionHeading className="mb-3" title="Pagos a proveedores"
        description="Cotizaciones de eventos de los últimos tres meses y los próximos seis, los vencimientos del mes del calendario y toda deuda vencida o sin vencimiento." />
      <div className="surface">
        <div className="space-y-4 px-4 py-4 sm:px-5">
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <Field label="Estado del pago">
              <select value={filtro} onChange={e => elegirFiltro(e.target.value as Filtro)}>
                {FILTROS.map(opcion => <option key={opcion.id} value={opcion.id}>{opcion.label}</option>)}
              </select>
            </Field>
            <Field label="Buscar cotización">
              <input type="search" placeholder="Proveedor, evento o concepto" value={busqueda}
                onChange={e => { setBusqueda(e.target.value); setPagina(0); }} />
            </Field>
          </div>
          <dl className="divide-y divide-border-subtle border-t border-border-subtle text-sm">
            {MONEDAS.map(moneda => (
              <div key={moneda} className="flex flex-wrap justify-between gap-2 py-2">
                <dt className="text-neutral-600">Saldo pendiente en {moneda}</dt>
                <dd className="font-semibold tabular-nums [overflow-wrap:anywhere]">{importe(saldos[moneda], moneda)}</dd>
              </div>
            ))}
          </dl>
          <PagosSinVincular eventos={eventos} />
          {sinMoneda > 0 && <Alert tone="warning">
            Hay {sinMoneda} {sinMoneda === 1 ? "registro" : "registros"} con un medio de pago inválido fuera de los totales.
          </Alert>}
        </div>
        {visibles.length > 0 ? (
          <>
            <ul aria-label="Cotizaciones a proveedores" className="divide-y divide-border-subtle border-t border-border-subtle">
              {visibles.map(fila => <CotizacionFila key={fila.saldo.id} fila={fila} puedeEditar={puedeEditar} puedePagar={puedePagar} />)}
            </ul>
            <footer className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-4 py-2 sm:px-5">
              <p role="status" className="text-xs text-neutral-600">{textoCantidad}</p>
              {ultimaPagina > 0 && <nav aria-label="Páginas de cotizaciones" className="flex gap-2">
                <Button variant="secondary" disabled={paginaVisible === 0} onClick={() => setPagina(paginaVisible - 1)}>Anterior</Button>
                <Button variant="secondary" disabled={paginaVisible === ultimaPagina} onClick={() => setPagina(paginaVisible + 1)}>Siguiente</Button>
              </nav>}
            </footer>
          </>
        ) : <EmptyState compact className="border-t border-border-subtle"
          title={termino || filtro !== "pendientes" ? "Sin cotizaciones para este filtro" : "Sin cotizaciones pendientes"} />}
      </div>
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
    <form onSubmit={guardar} className="space-y-2">
      <Field label="Fecha límite" className="max-w-44">
        <input type="date" min="2000-01-01" max="2100-12-31" value={fecha} disabled={guardando}
          onChange={e => setFecha(e.target.value)} />
      </Field>
      {fecha !== (saldo.vencimiento ?? "") && <Button type="submit" loading={guardando}>Guardar fecha</Button>}
      {error && <Alert tone="danger">{error}</Alert>}
    </form>
  );
}
