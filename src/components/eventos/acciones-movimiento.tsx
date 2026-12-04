"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ActionMenu } from "@/components/ui/action-menu";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { fechaArgentina } from "@/lib/fechas";
import { parseTipoCambioUsd } from "@/lib/metodos-pago";
import { formatMontoInput, monedaDeMetodo, normalizarMontoAr } from "@/lib/montos-input";

const METODOS = {
  EFECTIVO_ARS: "Efectivo ARS",
  TRANSF_ARS: "Transferencia ARS",
  EFECTIVO_USD: "Efectivo USD",
  TRANSF_USD: "Transferencia USD",
};

export type MovimientoEditable = {
  id: string;
  monto: number;
  metodoPago?: string | null;
  tipoCambio?: number | null;
  fecha: Date;
  concepto: string | null;
  numeroFactura?: string | null;
};

type DatosEdicion =
  | { clase: "cobro"; tipo: string }
  | { clase: "caja"; sentido: string; empleadaEncargada: string }
  | { clase: "pago"; compromisoId?: string | null; cotizaciones: { id: string; label: string }[] }
  | { clase: "cotizacion"; fechaVencimiento?: Date | null };

type Fila = {
  movimiento: MovimientoEditable;
  datos: DatosEdicion;
  etiqueta: string;
  editar: boolean;
  eliminar: boolean;
};

const RECURSOS = {
  cobro: { ruta: "ingresos", nombre: "el cobro" },
  caja: { ruta: "caja-chica", nombre: "el movimiento de caja" },
  pago: { ruta: "pagos-proveedor", nombre: "el pago" },
  cotizacion: { ruta: "pagos-proveedor", nombre: "la cotización" },
};

export async function cambiarRegistro(url: string, method: "PATCH" | "POST" | "DELETE", body?: Record<string, unknown>) {
  const res = await fetch(url, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : "No se pudo completar el cambio.");
  }
}

export function useAccionesMovimiento() {
  const router = useRouter();
  const [confirmar, confirmacion] = useConfirm();
  const [edicion, setEdicion] = useState<Fila | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const eliminando = useRef(false);

  async function eliminar(fila: Fila) {
    if (eliminando.current) return;
    eliminando.current = true;
    const { ruta, nombre } = RECURSOS[fila.datos.clase];
    const { id, monto, metodoPago } = fila.movimiento;
    try {
      const aceptado = await confirmar({
        titulo: `¿Eliminar ${nombre}?`,
        detalle: `${fila.etiqueta} · ${importeEvento(decimalEvento(monto), monedaDeMetodo(metodoPago))}. La eliminación es definitiva.`,
        confirmar: "Eliminar",
        peligro: true,
      });
      if (!aceptado) return;
      setOcupado(true);
      setError("");
      await cambiarRegistro(`/api/${ruta}/${id}`, "DELETE");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el registro.");
    } finally {
      eliminando.current = false;
      setOcupado(false);
    }
  }

  return {
    acciones(fila: Fila) {
      if (!fila.editar && !fila.eliminar) return null;
      return (
        <ActionMenu label={`Acciones de ${fila.etiqueta}`} triggerClassName="icon-btn icon-btn-md" items={[
          ...(fila.editar ? [{ label: "Editar", disabled: ocupado, onSelect: () => { setError(""); setEdicion(fila); } }] : []),
          ...(fila.eliminar ? [{ label: "Eliminar", danger: true, disabled: ocupado, onSelect: () => eliminar(fila) }] : []),
        ]} />
      );
    },
    dialogos: <>
      {confirmacion}
      {error && <Alert tone="danger">{error}</Alert>}
      {edicion && <EditarMovimiento key={edicion.movimiento.id} fila={edicion} onClose={() => setEdicion(null)} onSaved={() => {
        setEdicion(null);
        router.refresh();
      }} />}
    </>,
  };
}

function metodoInicial(metodo?: string | null) {
  if (!metodo || metodo === "EFECTIVO") return "EFECTIVO_ARS";
  return metodo === "TRANSFERENCIA" ? "TRANSF_ARS" : metodo;
}

function normalizarTipoCambio(texto: string) {
  const limpio = texto.trim();
  if (limpio.includes(",")) {
    const [entero, fraccion, ...resto] = limpio.split(",");
    if (resto.length || !/^(\d+|\d{1,3}(\.\d{3})+)$/.test(entero)) return limpio;
    return entero.replaceAll(".", "") + "." + fraccion;
  }
  return /^\d{1,3}(\.\d{3})+$/.test(limpio) ? limpio.replaceAll(".", "") : limpio;
}

function valoresIniciales({ movimiento, datos }: Fila) {
  return {
    monto: formatMontoInput(decimalEvento(movimiento.monto).toFixed(2)),
    metodoPago: metodoInicial(movimiento.metodoPago),
    tipoCambio: movimiento.tipoCambio == null ? "" : String(movimiento.tipoCambio).replace(".", ","),
    fecha: fechaArgentina(movimiento.fecha),
    concepto: movimiento.concepto ?? "",
    numeroFactura: movimiento.numeroFactura ?? "",
    tipo: datos.clase === "cobro" ? datos.tipo : "",
    sentido: datos.clase === "caja" ? datos.sentido : "",
    empleadaEncargada: datos.clase === "caja" ? datos.empleadaEncargada : "",
    fechaVencimiento: datos.clase === "cotizacion" && datos.fechaVencimiento ? fechaArgentina(datos.fechaVencimiento) : "",
    compromisoId: datos.clase === "pago" ? datos.compromisoId ?? "" : "",
  };
}

function EditarMovimiento({ fila, onClose, onSaved }: { fila: Fila; onClose: () => void; onSaved: () => void }) {
  const { movimiento, datos, etiqueta } = fila;
  const { ruta, nombre } = RECURSOS[datos.clase];
  const formId = useId();
  const [inicial] = useState(() => valoresIniciales(fila));
  const [form, setForm] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const moneda = monedaDeMetodo(form.metodoPago);
  const admiteFactura = (datos.clase === "cobro" || datos.clase === "pago") && form.metodoPago.startsWith("TRANSF_");
  const ligado = datos.clase === "pago" && Boolean(inicial.compromisoId);
  const cambio = (campo: keyof typeof form, valor: string) => setForm(actual => ({ ...actual, [campo]: valor }));

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (guardando) return;
    const cambios: Record<string, unknown> = {};
    for (const campo of Object.keys(form) as (keyof typeof form)[]) {
      if (form[campo] !== inicial[campo]) cambios[campo] = form[campo].trim() || null;
    }
    if (Object.hasOwn(cambios, "monto")) {
      const monto = normalizarMontoAr(form.monto);
      if (!monto) return setError("Ingresá un monto mayor a cero, con hasta dos decimales.");
      if (decimalEvento(monto).eq(decimalEvento(movimiento.monto))) delete cambios.monto;
      else cambios.monto = monto;
    }
    if (moneda !== "USD") delete cambios.tipoCambio;
    else if (Object.hasOwn(cambios, "tipoCambio")) {
      const tc = normalizarTipoCambio(form.tipoCambio);
      if (tc && parseTipoCambioUsd(tc) === null) return setError("Ingresá un tipo de cambio válido, con hasta seis decimales.");
      cambios.tipoCambio = tc || null;
    }
    if (!admiteFactura) delete cambios.numeroFactura;
    if (!Object.keys(cambios).length) return onClose();
    if (movimiento.metodoPago === "TRANSFERENCIA" || movimiento.metodoPago === "EFECTIVO") {
      // Conserva la factura de una transferencia histórica al corregir otros datos.
      cambios.metodoPago = form.metodoPago;
    }

    setGuardando(true);
    setError("");
    try {
      await cambiarRegistro(`/api/${ruta}/${movimiento.id}`, "PATCH", cambios);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Editar ${nombre}`} description={etiqueta} dismissible={!guardando}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={guardando}>Cancelar</Button>
        <Button type="submit" form={formId} loading={guardando}>Guardar cambios</Button>
      </>}>
      <form id={formId} onSubmit={guardar} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={guardando}>
          <Field label={`Monto (${moneda})`} required>
            <input required inputMode="decimal" value={form.monto} onChange={e => cambio("monto", e.target.value)} onBlur={() => cambio("monto", formatMontoInput(form.monto))} />
          </Field>
          <Field label="Fecha" required>
            <input type="date" required value={form.fecha} onChange={e => cambio("fecha", e.target.value)} />
          </Field>
          <Field label="Forma de pago" hint={ligado ? "Para cambiar la moneda, guardá el pago sin imputar primero." : undefined}>
            <select value={form.metodoPago} onChange={e => cambio("metodoPago", e.target.value)}>
              {!(inicial.metodoPago in METODOS) && <option value={inicial.metodoPago}>{inicial.metodoPago}</option>}
              {Object.entries(METODOS).map(([metodo, label]) => (
                <option key={metodo} value={metodo} disabled={ligado && monedaDeMetodo(metodo) !== monedaDeMetodo(inicial.metodoPago)}>{label}</option>
              ))}
            </select>
          </Field>
          {moneda === "USD" && <Field label="Tipo de cambio USD a ARS" hint="Vacío usa el tipo de cambio del evento.">
            <input inputMode="decimal" value={form.tipoCambio} onChange={e => cambio("tipoCambio", e.target.value)} />
          </Field>}
          {admiteFactura && <Field label="Número de factura">
            <input maxLength={40} value={form.numeroFactura} onChange={e => cambio("numeroFactura", e.target.value)} />
          </Field>}
          {datos.clase === "cobro" && <Field label="Tipo de cobro">
            <select value={form.tipo} onChange={e => cambio("tipo", e.target.value)}>
              {!["SENA", "ANTICIPO", "PAGO"].includes(inicial.tipo) && <option value={inicial.tipo}>{inicial.tipo}</option>}
              <option value="SENA">Seña</option><option value="ANTICIPO">Anticipo</option><option value="PAGO">Pago</option>
            </select>
          </Field>}
          {datos.clase === "caja" && <>
            <Field label="Movimiento">
              <select value={form.sentido} onChange={e => cambio("sentido", e.target.value)}>
                <option value="INGRESO">Entra a caja</option><option value="EGRESO">Sale de caja</option>
              </select>
            </Field>
            <Field label="Encargado/a" required>
              <input required maxLength={120} value={form.empleadaEncargada} onChange={e => cambio("empleadaEncargada", e.target.value)} />
            </Field>
          </>}
          {datos.clase === "cotizacion" && <Field label="Fecha límite de pago">
            <input type="date" min="2000-01-01" max="2100-12-31" value={form.fechaVencimiento} onChange={e => cambio("fechaVencimiento", e.target.value)} />
          </Field>}
          {datos.clase === "pago" && (datos.cotizaciones.length > 0 || inicial.compromisoId) && <Field label="Cotización imputada" className="sm:col-span-2">
            <select value={form.compromisoId} onChange={e => cambio("compromisoId", e.target.value)}>
              <option value="">Sin imputar</option>
              {inicial.compromisoId && !datos.cotizaciones.some(c => c.id === inicial.compromisoId) &&
                <option value={inicial.compromisoId}>Cotización actual</option>}
              {datos.cotizaciones.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>}
          <Field label="Concepto" className="sm:col-span-2">
            <textarea maxLength={500} rows={2} value={form.concepto} onChange={e => cambio("concepto", e.target.value)} />
          </Field>
        </fieldset>
      </form>
    </Dialog>
  );
}
