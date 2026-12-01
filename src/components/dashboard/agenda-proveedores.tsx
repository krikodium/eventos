"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AgendaEvento, SaldoProveedor } from "@/lib/agenda-proveedores";

function importe(valor: string, moneda: string) {
  const [entero, centavos] = valor.split(".");
  return `${moneda === "USD" ? "US$" : "$"} ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${centavos}`;
}
function plazo(c: SaldoProveedor) {
  if (c.pendiente === "0.00") return "Saldado";
  if (c.dias === null) return "Sin fecha límite";
  if (c.dias < 0) return `Vencido hace ${-c.dias} día${c.dias === -1 ? "" : "s"}`;
  if (c.dias === 0) return "Vence hoy";
  return `Vence en ${c.dias} día${c.dias === 1 ? "" : "s"}`;
}
export function AgendaProveedores({ eventos, puedeEditar, puedePagar, enEvento = false }: {
  eventos: AgendaEvento[]; puedeEditar: boolean; puedePagar: boolean; enEvento?: boolean;
}) {
  const [filtro, setFiltro] = useState("pendientes");
  const [busqueda, setBusqueda] = useState("");
  const visibles = eventos.map(e => ({ ...e, saldos: e.saldos.filter(c => {
    const coincide = `${e.nombre} ${c.proveedor} ${c.rubro} ${c.concepto ?? ""}`.toLocaleLowerCase("es-AR").includes(busqueda.toLocaleLowerCase("es-AR"));
    const pendiente = c.pendiente !== "0.00";
    return coincide && (filtro === "todos" || (pendiente && (filtro === "pendientes" || (filtro === "vencidos" && c.dias !== null && c.dias < 0) || (filtro === "semana" && c.dias !== null && c.dias >= 0 && c.dias <= 7) || (filtro === "sin-fecha" && c.dias === null))));
  }) })).filter(e => e.saldos.length > 0 || enEvento);
  return <section className="mb-8 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm" aria-label="Agenda de pagos a proveedores">
    <div className="border-b border-neutral-100 p-5">
      <h2 className="text-lg font-semibold text-neutral-950">Pagos a proveedores</h2>
      <p className="mt-1 text-sm text-neutral-500">Saldos por cotización y fecha límite. Efectivo y transferencias separados por moneda.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <input aria-label="Buscar evento o proveedor" placeholder="Buscar evento o proveedor…" value={busqueda} onChange={e => setBusqueda(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-neutral-200 px-3 py-2 text-sm sm:max-w-xs" />
        <select aria-label="Filtrar vencimientos" value={filtro} onChange={e => setFiltro(e.target.value)} className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm">
          <option value="pendientes">Pendientes</option><option value="vencidos">Vencidos</option><option value="semana">Próximos 7 días</option><option value="sin-fecha">Sin fecha límite</option><option value="todos">Todos, incluidos saldados</option>
        </select>
      </div>
    </div>
    <div className="divide-y divide-neutral-100">
      {visibles.length === 0 && <p className="p-8 text-center text-sm text-neutral-500">No hay cotizaciones que coincidan con este filtro. Los pagos sin cotización se ven en el historial del evento.</p>}
      {visibles.map(e => <article key={e.id} className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><Link href={`/eventos/${e.id}?s=pagos`} className="font-semibold text-neutral-950 hover:text-accent-600">{e.nombre} →</Link><p className="mt-1 text-xs text-neutral-500">Evento · {e.fecha.split("-").reverse().join("/")}</p></div>
          <div className="flex flex-wrap gap-2">{e.totales.filter(t => t.pendiente !== "0.00").map(t => <span key={t.moneda} className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">Pendiente {t.moneda} · {importe(t.pendiente, t.moneda)}</span>)}</div>
        </div>
        <div className="mb-4 grid gap-2 sm:grid-cols-2">{e.totales.filter(t => t.pendiente !== "0.00" || t.efectivo !== "0.00" || t.transferencia !== "0.00").map(t => <dl key={t.moneda} className="rounded-xl bg-neutral-50 p-3 text-xs">
          <dt className="mb-2 font-bold text-neutral-500">PAGADO · {t.moneda} · TODO EL EVENTO</dt>
          <div className="flex flex-wrap gap-x-5 gap-y-2"><div><dt className="text-neutral-500">Efectivo</dt><dd className="mt-1 font-semibold text-neutral-900">{importe(t.efectivo, t.moneda)}</dd></div><div><dt className="text-neutral-500">Transferencia</dt><dd className="mt-1 font-semibold text-neutral-900">{importe(t.transferencia, t.moneda)}</dd></div><div><dt className="text-neutral-500">De lo transferido, con factura</dt><dd className="mt-1 font-semibold text-neutral-900">{importe(t.conFactura, t.moneda)}</dd></div></div>
          {t.sinImputar !== "0.00" && <p className="mt-3 text-amber-800">{importe(t.sinImputar, t.moneda)} sin imputar a cotizaciones: no descuenta deuda automáticamente.</p>}
        </dl>)}</div>
        <div className={`grid gap-3 ${e.saldos.length > 1 ? "lg:grid-cols-2" : ""}`}>{e.saldos.map(c => <div key={c.id} className="rounded-xl border border-neutral-200 p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words font-semibold text-neutral-900">{c.proveedor}</h3><p className="mt-1 text-xs text-neutral-500">{c.rubro}{c.concepto ? ` · ${c.concepto}` : ""}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${c.pendiente === "0.00" ? "bg-emerald-50 text-emerald-800" : c.dias !== null && c.dias < 0 ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-900"}`}>{plazo(c)}</span></div>
          <div className="mt-4 flex items-end justify-between gap-3"><div><p className="text-xs text-neutral-500">Saldo pendiente · {c.moneda}</p><p className="mt-1 text-xl font-semibold tabular-nums text-neutral-950">{importe(c.pendiente, c.moneda)}</p></div><p className="text-right text-xs text-neutral-500">Acordado {importe(c.acordado, c.moneda)}<br />Pagado {importe(c.pagado, c.moneda)}</p></div>
          <div className="my-3 h-1.5 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-label={`Pagado a ${c.proveedor}`} aria-valuenow={c.avance} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-accent-500" style={{ width: `${c.avance}%` }} /></div>
          <p className="text-xs text-neutral-500">Efectivo {importe(c.efectivo, c.moneda)} · Transferencia {importe(c.transferencia, c.moneda)}</p>
          {c.excedente !== "0.00" && <p className="mt-2 text-xs font-medium text-amber-800">Pago excedente: {importe(c.excedente, c.moneda)}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3">
            <Vencimiento key={`${c.id}-${c.vencimiento}`} saldo={c} puedeEditar={puedeEditar} />
            {puedePagar && c.pendiente !== "0.00" && <Link className="text-xs font-semibold text-accent-600 hover:underline" href={`/eventos/${e.id}?s=pagos&compromiso=${c.id}`}>Registrar pago →</Link>}
          </div>
        </div>)}</div>
      </article>)}
    </div>
  </section>;
}
export function Vencimiento({ saldo, puedeEditar }: { saldo: SaldoProveedor; puedeEditar: boolean }) {
  const router = useRouter();
  const [fecha, setFecha] = useState(saldo.vencimiento ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true); setError("");
    try {
      const res = await fetch(`/api/pagos-proveedor/${saldo.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fechaVencimiento: fecha || null }) });
      if (!res.ok) throw new Error((await res.json()).error ?? "No se pudo guardar");
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar"); }
    finally { setGuardando(false); }
  }
  if (!puedeEditar) return <p className="text-xs text-neutral-500">Fecha límite: {saldo.vencimiento?.split("-").reverse().join("/") ?? "Sin definir"}</p>;
  return <form onSubmit={guardar} className="flex flex-wrap items-center gap-2 text-xs">
    <label htmlFor={`venc-${saldo.id}`} className="text-neutral-500">Fecha límite</label>
    <input id={`venc-${saldo.id}`} type="date" min="2000-01-01" max="2100-12-31" value={fecha} onChange={e => setFecha(e.target.value)} className="max-w-36 rounded border border-neutral-200 px-2 py-1" />
    {fecha !== (saldo.vencimiento ?? "") && <button disabled={guardando} className="font-semibold text-accent-600 disabled:opacity-50">{guardando ? "Guardando…" : "Guardar"}</button>}
    {error && <p role="alert" className="w-full text-rose-700">{error}</p>}
  </form>;
}
