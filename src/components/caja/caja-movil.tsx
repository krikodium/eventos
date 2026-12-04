"use client";

import { useRef, useState } from "react";
import { formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";
import { useRouter } from "next/navigation";
import { parseMontoPositivo } from "@/lib/metodos-pago";
import { fechaArgentina } from "@/lib/fechas";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { KpiBand } from "@/components/ui/kpi-band";
import { Segmented } from "@/components/ui/segmented";
import { importeConMoneda } from "@/components/dashboard/importes-por-moneda";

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

const METODOS = [
  { value: "EFECTIVO_ARS", label: "Efectivo ARS" },
  { value: "TRANSF_ARS", label: "Transf. ARS" },
  { value: "EFECTIVO_USD", label: "Efectivo USD" },
  { value: "TRANSF_USD", label: "Transf. USD" },
];

const SENTIDOS = [
  { value: "EGRESO", label: "Gasto" },
  { value: "INGRESO", label: "Reposición" },
] satisfies { value: "EGRESO" | "INGRESO"; label: string }[];

const fechaFmt = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC" });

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
    () => eventos.find((e) => e.id === eventoInicial)?.id ?? eventos[0]?.id ?? ""
  );
  const [sentido, setSentido] = useState<"EGRESO" | "INGRESO">("EGRESO");
  const [monto, setMonto] = useState("");
  const [concepto, setConcepto] = useState("");
  const [metodoPago, setMetodoPago] = useState("EFECTIVO_ARS");
  const [tipoCambio, setTipoCambio] = useState("");
  const guardandoRef = useRef(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const caja = eventos.find((e) => e.id === eventoId);

  const moneda = metodoPago.endsWith("_USD") ? "USD" : "ARS";

  async function guardar() {
    if (guardandoRef.current || !caja) return;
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
    guardandoRef.current = true;
    setGuardando(true);
    setError("");
    setOkMsg("");
    try {
      const res = await fetch(`/api/eventos/${caja.id}/movimientos`, {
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
              fecha: fechaArgentina(new Date()),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "No se pudo guardar");
      setOkMsg(`${sentido === "EGRESO" ? "Gasto" : "Ingreso"} de ${importeConMoneda(valor, moneda)} registrado.`);
      setMonto("");
      setConcepto("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  function sumarAlMonto(incremento: number) {
    const base = monto.trim() ? normalizarMontoAr(monto) : "0";
    const partes = base?.match(/^(\d+)(?:\.(\d{0,2}))?$/);
    if (!partes) {
      setError("El monto no tiene un formato válido (ej. 1.500 o 1500,50).");
      return;
    }
    const cien = BigInt(100);
    const centavos = BigInt(partes[1]) * cien + BigInt((partes[2] ?? "").padEnd(2, "0")) + BigInt(incremento) * cien;
    if (centavos > BigInt(Number.MAX_SAFE_INTEGER)) {
      setError("El monto supera el máximo admitido.");
      return;
    }
    setMonto(formatMontoInput(`${centavos / cien}.${String(centavos % cien).padStart(2, "0")}`));
    setError("");
  }

  if (eventos.length === 0) {
    return (
      <div className="surface">
        <EmptyState compact title="No hay eventos con caja chica disponible"
          actions={<Button href="/eventos" variant="secondary">Ver eventos</Button>} />
      </div>
    );
  }

  const enlaceCaja = caja ? `/eventos/${caja.id}?s=caja` : null;
  const fechaEvento = caja ? fechaArgentina(new Date(caja.fecha)) : null;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <Field label="Caja del evento" className="w-full sm:max-w-md">
            <select value={caja?.id ?? ""} disabled={guardando} onChange={e => { setEventoId(e.target.value); setOkMsg(""); setError(""); }}>
              {!caja && <option value="" disabled>Elegí un evento</option>}
              {eventos.map(e => <option key={e.id} value={e.id}>{e.nombre} · {e.cliente}</option>)}
            </select>
          </Field>
          {enlaceCaja && <Button href={enlaceCaja} variant="secondary">Ver caja del evento</Button>}
        </div>
        {caja && fechaEvento && <>
          <KpiBand label="Disponible por moneda" items={[
          { label: "Disponible en pesos", value: importeConMoneda(caja.saldoArs, "ARS"), tone: caja.saldoArs.startsWith("-") ? "negative" : "neutral" },
          { label: "Disponible en dólares", value: importeConMoneda(caja.saldoUsd, "USD"), tone: caja.saldoUsd.startsWith("-") ? "negative" : "neutral" },
        ]} />
          <p className="text-sm text-neutral-600">{caja.movimientos.length} movimientos · Evento del <time dateTime={fechaEvento}>{fechaFmt.format(new Date(fechaEvento))}</time></p>
        </>}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="min-w-0">
          <SectionHeading title="Nuevo movimiento" className="mb-3" />
          <form className="surface space-y-4 p-4 sm:p-5" onSubmit={e => { e.preventDefault(); void guardar(); }}>
            <fieldset disabled={guardando} className="min-w-0 space-y-4 disabled:opacity-60">
              <legend className="sr-only">Datos del movimiento</legend>
              <Segmented options={SENTIDOS} value={sentido} className="[&_button]:min-h-10"
                onChange={s => { setSentido(s); setOkMsg(""); }} ariaLabel="Tipo de movimiento" />
              <Field label={`Monto del movimiento · ${moneda}`} required>
                <input inputMode="decimal" autoComplete="off" value={monto}
                  onChange={e => setMonto(e.target.value)} onBlur={() => setMonto(formatMontoInput)} placeholder="0" className="text-right tabular-nums" />
              </Field>
              <div className="flex flex-wrap gap-2">
                {(moneda === "USD" ? [10, 20, 50, 100] : [1000, 2000, 5000, 10000]).map(v => (
                  <Button key={v} variant="secondary" onClick={() => sumarAlMonto(v)}>+{v.toLocaleString("es-AR")}</Button>
                ))}
                {monto && <Button variant="ghost" onClick={() => setMonto("")}>Borrar monto</Button>}
              </div>
              <Field label="Concepto">
                <input value={concepto} maxLength={500} onChange={e => setConcepto(e.target.value)} placeholder="Ej. taxi, comida del equipo" />
              </Field>
              <Field label="Medio de pago">
                <select value={metodoPago} onChange={e => setMetodoPago(e.target.value)}>
                  {METODOS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </Field>
              {moneda === "USD" && <Field label="Tipo de cambio del día (ARS por USD)"
                hint="Si lo dejás vacío, se usa el del evento. Si el evento no tiene, este gasto no suma en los totales en pesos.">
                <input inputMode="decimal" autoComplete="off" value={tipoCambio} onChange={e => setTipoCambio(e.target.value)} placeholder="Ej. 1.215" />
              </Field>}
            </fieldset>
            {error && <Alert tone="danger">{error}</Alert>}
            {okMsg && <Alert tone="success">{okMsg}</Alert>}
            <Button type="submit" disabled={!caja || !monto} loading={guardando} className="w-full sm:w-auto">
              Registrar {sentido === "EGRESO" ? "gasto" : "reposición"}
            </Button>
          </form>
        </section>

        <section className="min-w-0">
          <SectionHeading title="Últimos movimientos" className="mb-3" />
          <div className="surface">
            {caja && caja.movimientos.length > 0 ? <>
              <ul className="divide-y divide-border-subtle">
                {caja.movimientos.slice(0, 8).map(m => {
                  const esEgreso = m.sentido !== "INGRESO";
                  const fecha = fechaArgentina(new Date(m.fecha));
                  return (
                    <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-2 px-4 py-3 sm:px-5">
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="text-sm font-medium text-neutral-800">{m.concepto || (esEgreso ? "Gasto" : "Reposición")}</p>
                        <p className="mt-1 text-xs text-neutral-600"><time dateTime={fecha}>{fechaFmt.format(new Date(fecha))}</time> · {m.empleadaEncargada}</p>
                        <p className="mt-1 text-xs text-neutral-600">{METODOS.find(metodo => metodo.value === m.metodoPago)?.label ?? "Efectivo ARS"}</p>
                      </div>
                      <p className={`max-w-40 text-right text-sm font-semibold tabular-nums [overflow-wrap:anywhere] ${esEgreso ? "text-neutral-800" : "text-emerald-700"}`}>
                        {esEgreso ? "−" : "+"}{importeConMoneda(m.monto, m.metodoPago?.endsWith("_USD") ? "USD" : "ARS")}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {enlaceCaja && caja.movimientos.length > 8 && <div className="surface-footer">
                <Button href={enlaceCaja} variant="ghost">Ver todos los movimientos</Button>
              </div>}
            </> : <EmptyState compact title="Sin movimientos" description="Los gastos y reposiciones registrados aparecen acá." />}
          </div>
        </section>
      </div>
    </div>
  );
}
