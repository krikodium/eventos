"use client";

import { useMemo, useState } from "react";
import { formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { parseMontoPositivo } from "@/lib/metodos-pago";
import { FinanceIcon } from "@/components/ui/finance-icon";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

/** Caja por evento: carga rápida e historial, con saldos separados por moneda. */

export type CajaEvento = {
  id: string;
  nombre: string;
  cliente: string;
  fecha: string;
  estado: string;
  saldoArs: string;
  saldoUsd: string;
  movimientos: {
    id: string;
    monto: number;
    sentido: string;
    metodoPago: string | null;
    concepto: string | null;
    empleadaEncargada: string;
    fecha: string;
  }[];
};

const money = (v: number | string, moneda: "ARS" | "USD" = "ARS") =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: moneda,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(v));

const METODOS = [
  { value: "EFECTIVO_ARS", label: "Efectivo ARS" },
  { value: "TRANSF_ARS", label: "Transf. ARS" },
  { value: "EFECTIVO_USD", label: "Efectivo USD" },
  { value: "TRANSF_USD", label: "Transf. USD" },
];

const ctl =
  "h-12 w-full rounded-lg border border-neutral-300 bg-white px-3 text-base text-neutral-900 transition focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/10";

export function CajaMovil({
  eventos,
  nombreUsuario,
  eventoInicial,
}: {
  eventos: CajaEvento[];
  nombreUsuario: string;
  eventoInicial?: string;
}) {
  const router = useRouter();
  const [eventoId, setEventoId] = useState(
    eventos.some((e) => e.id === eventoInicial) ? eventoInicial! : (eventos[0]?.id ?? "")
  );
  const [sentido, setSentido] = useState<"EGRESO" | "INGRESO">("EGRESO");
  const [monto, setMonto] = useState("");
  const [concepto, setConcepto] = useState("");
  const [metodoPago, setMetodoPago] = useState("EFECTIVO_ARS");
  const [tipoCambio, setTipoCambio] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const caja = useMemo(() => eventos.find((e) => e.id === eventoId), [eventos, eventoId]);

  const moneda = metodoPago.endsWith("_USD") ? "USD" : "ARS";

  async function guardar() {
    if (guardando) return;
    if (!eventoId) return;
    const montoNormalizado = normalizarMontoAr(monto);
    const valor = montoNormalizado ? parseMontoPositivo(montoNormalizado) : null;
    if (valor === null) {
      setError("Ingresá un monto mayor a cero, con hasta dos decimales.");
      return;
    }
    const tc = moneda === "USD" ? normalizarMontoAr(tipoCambio) : null;
    if (moneda === "USD" && tipoCambio.trim() && tc === null) {
      setError("El tipo de cambio no es válido (ej. 1.215 o 1215,50).");
      return;
    }
    setGuardando(true);
    setError("");
    setOkMsg("");
    try {
      const res = await fetch(`/api/eventos/${eventoId}/movimientos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movimientos: [
            {
              tipo: "CAJA",
              monto: montoNormalizado,
              metodoPago,
              sentido,
              concepto: concepto || null,
              empleadaEncargada: nombreUsuario,
              tipoCambio: tc,
              fecha: new Date().toISOString().slice(0, 10),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "No se pudo guardar");
      setOkMsg(`${sentido === "EGRESO" ? "Gasto" : "Ingreso"} de ${money(valor, moneda)} registrado.`);
      setMonto("");
      setConcepto("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  if (eventos.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
        <p className="text-sm text-neutral-600">No hay eventos con caja chica disponible.</p>
        <Link
          href="/eventos"
          className="mt-4 inline-flex rounded-md bg-accent-600 px-4 py-2 text-[13px] font-semibold text-white"
        >
          Ver eventos
        </Link>
      </div>
    );
  }

  return (
    <div className="cash-workspace">
      <section className="finance-card cash-overview">
        <div className="cash-selector">
          <span className="finance-icon"><FinanceIcon name="wallet" /></span>
          <div className="min-w-0 flex-1">
            <label htmlFor="caja-evento" className="mb-2 block text-xs font-medium text-neutral-500">Caja del evento</label>
            <select id="caja-evento" value={eventoId} disabled={guardando}
              onChange={(e) => { setEventoId(e.target.value); setOkMsg(""); setError(""); }} className={ctl}>
              {eventos.map((e) => <option key={e.id} value={e.id}>{e.nombre} — {e.cliente}</option>)}
            </select>
          </div>
        </div>
        {caja && <>
          <div className="cash-balances">
            <div><p className="finance-label">Disponible en pesos</p><p className={`finance-balance ${Number(caja.saldoArs) < 0 ? "text-rose-700" : ""}`}>{money(caja.saldoArs)}</p></div>
            <div><p className="finance-label">Disponible en dólares</p><p className={`finance-balance ${Number(caja.saldoUsd) < 0 ? "text-rose-700" : ""}`}>{money(caja.saldoUsd, "USD")}</p></div>
          </div>
          <div className="cash-overview-footer">
            <p>{caja.movimientos.length} movimientos · {new Date(caja.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })}</p>
            <Link href={`/eventos/${caja.id}?s=caja`} className="finance-text-link">Ver evento <span aria-hidden="true">↗</span></Link>
          </div>
        </>}
      </section>

      <div className="cash-columns">
        <form className="finance-card cash-form" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <div className="mb-6 flex items-center justify-between gap-3">
            <div><h2 className="finance-section-title">Nuevo movimiento</h2><p className="mt-1 text-sm text-neutral-500">Registrá los gastos y reposiciones del evento.</p></div>
            <span className="finance-icon"><FinanceIcon name="plus" /></span>
          </div>
          <fieldset disabled={guardando} className="min-w-0 disabled:opacity-60">
            <legend className="sr-only">Datos del movimiento</legend>
            <div className="cash-segment mb-6">
              {(["EGRESO", "INGRESO"] as const).map((s) => <button key={s} type="button" aria-pressed={sentido === s} onClick={() => { setSentido(s); setOkMsg(""); }} className={sentido === s ? "is-selected" : ""}>
                <FinanceIcon name={s === "EGRESO" ? "out" : "in"} />{s === "EGRESO" ? "Gasto" : "Reposición"}
              </button>)}
            </div>
            <label htmlFor="caja-monto" className="finance-label">Monto del movimiento · {moneda}</label>
            <input id="caja-monto" inputMode="decimal" autoComplete="off" required value={monto} onChange={(e) => setMonto(e.target.value)} onBlur={() => setMonto((m) => formatMontoInput(m))} placeholder="0" className="cash-amount text-right tabular-nums" />
            <div className="mt-3 flex flex-wrap gap-2">
              {(moneda === "USD" ? [10, 20, 50, 100] : [1000, 2000, 5000, 10000]).map((v) => <button key={v} type="button" onClick={() => {
                // Parseo decimal y suma enteros: no redondear silenciosamente el input.
                const base = monto.trim() ? normalizarMontoAr(monto) : "0";
                const partes = base?.match(/^(\d+)(?:\.(\d{0,2}))?$/);
                if (!partes) { setError("El monto no tiene un formato válido (ej. 1.500 o 1500,50)."); return; }
                const centavos = BigInt(partes[1]) * BigInt(100) + BigInt((partes[2] ?? "").padEnd(2, "0")) + BigInt(v) * BigInt(100);
                if (centavos > BigInt(Number.MAX_SAFE_INTEGER)) { setError("El monto supera el máximo admitido."); return; }
                setMonto(formatMontoInput(`${centavos / BigInt(100)}.${String(centavos % BigInt(100)).padStart(2, "0")}`));
                setError("");
              }} className="cash-quick">+{v.toLocaleString("es-AR")}</button>)}
              {monto && <button type="button" onClick={() => setMonto("")} className="cash-quick">Borrar</button>}
            </div>
            <label htmlFor="caja-concepto" className="finance-label mb-2 mt-6 block">Concepto</label>
            <input id="caja-concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej.: taxi, comida del equipo…" className={ctl} />
            <label htmlFor="caja-metodo" className="finance-label mb-2 mt-5 block">Medio de pago</label>
            <select id="caja-metodo" value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)} className={ctl}>
              {METODOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            {moneda === "USD" && <>
              <label htmlFor="caja-tc" className="finance-label mb-2 mt-5 block">Tipo de cambio del día (ARS por USD)</label>
              <input id="caja-tc" inputMode="decimal" autoComplete="off" value={tipoCambio} onChange={(e) => setTipoCambio(e.target.value)} placeholder="Ej.: 1.215" className={ctl} />
              {!tipoCambio.trim() && <p className="mt-2 text-xs text-amber-700">Sin tipo de cambio el movimiento no suma en los totales en pesos.</p>}
            </>}
          </fieldset>
          {error && <p role="alert" className="form-error mt-4">{error}</p>}
          {okMsg && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{okMsg}</p>}
          <div className="cash-submit">
            <button type="submit" disabled={guardando || !monto} className="finance-action finance-action-primary w-full justify-center">
              {guardando ? <LoadingSpinner className="h-4 w-4 text-white" /> : <FinanceIcon name="plus" />}
              {guardando ? "Guardando…" : `Registrar ${sentido === "EGRESO" ? "gasto" : "reposición"}`}
            </button>
            <p className="mt-3 text-center text-xs text-neutral-500">Se registra en la caja del evento seleccionado.</p>
          </div>
        </form>

        <section className="finance-card cash-history">
          <div className="flex items-center justify-between gap-3 p-6">
            <div><h2 className="finance-section-title">Últimos movimientos</h2><p className="mt-1 text-sm text-neutral-500">Actividad de esta caja</p></div>
            <span className="finance-icon"><FinanceIcon name="history" /></span>
          </div>
          {caja && caja.movimientos.length > 0 ? <>
            <ul className="divide-y divide-neutral-100">
              {caja.movimientos.slice(0, 8).map((m) => {
                const esEgreso = m.sentido !== "INGRESO";
                return <li key={m.id} className="cash-movement">
                  <span className={`movement-icon ${esEgreso ? "" : "movement-income"}`}><FinanceIcon name={esEgreso ? "out" : "in"} /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-neutral-800" title={m.concepto || undefined}>{m.concepto || (esEgreso ? "Gasto" : "Reposición")}</p>
                    <p className="mt-1 text-xs text-neutral-500">{new Date(m.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" })} · {m.empleadaEncargada}</p>
                    <p className="mt-1 text-xs text-neutral-400">{METODOS.find((metodo) => metodo.value === m.metodoPago)?.label ?? "Efectivo ARS"}</p>
                  </div>
                  <p className={`movement-amount ${esEgreso ? "text-neutral-800" : "text-emerald-700"}`}>{esEgreso ? "−" : "+"}{money(m.monto, m.metodoPago?.endsWith("_USD") ? "USD" : "ARS")}</p>
                </li>;
              })}
            </ul>
            <Link href={`/eventos/${caja.id}?s=caja`} className="finance-text-link block border-t border-neutral-100 p-5 text-center">Ver todos los movimientos →</Link>
          </> : <div className="cash-empty"><span className="finance-icon"><FinanceIcon name="wallet" /></span><h3 className="mt-4 text-sm font-medium text-neutral-800">Tu caja empieza acá</h3><p className="mt-2 max-w-60 text-sm leading-relaxed text-neutral-500">Cuando registres un gasto o una reposición, lo vas a ver en este historial.</p></div>}
        </section>
      </div>
    </div>
  );
}
