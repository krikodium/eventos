"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Select } from "@/components/ui/select";
import { FORMAS_PAGO } from "@/lib/presupuestos/cabecera";
import { hoyInput } from "@/lib/fechas";

export type EventoParaPresupuesto = {
  id: string;
  nombre: string;
  cliente: string;
  organizadora: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  presupuestoNro: string | null;
  formaPagoAcordada: string | null;
};

/**
 * Alta de la cabecera de un presupuesto. Al guardar lleva al editor por
 * sectores, que es donde se cargan los ítems.
 */
export function NuevoPresupuestoForm({ evento }: { evento: EventoParaPresupuesto | null }) {
  const router = useRouter();
  const [form, setForm] = useState(() => ({
    evento: evento?.nombre ?? "",
    cliente: evento?.cliente ?? "",
    empresa: evento?.organizadora ?? "",
    fecha: evento?.fecha ?? hoyInput(),
    validez: "15",
    presupuestoNro: evento?.presupuestoNro ?? "",
    formaPago: evento?.formaPagoAcordada ?? "",
  }));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const opcionesFormaPago = [
    { value: "", label: "Sin definir" },
    ...FORMAS_PAGO.map((f) => ({ value: f, label: f })),
    ...(form.formaPago && !(FORMAS_PAGO as readonly string[]).includes(form.formaPago)
      ? [{ value: form.formaPago, label: form.formaPago }]
      : []),
  ];

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const res = await fetch("/api/presupuestos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          eventoId: evento?.id ?? null,
          empresa: form.empresa || null,
          presupuestoNro: form.presupuestoNro || null,
          formaPago: form.formaPago || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : "No se pudo crear el presupuesto");
      router.push(`/presupuestos/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el presupuesto");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={crear} className="card p-5 sm:p-6" aria-label="Nuevo presupuesto">
      <p className="form-section mb-4">Paso 1 de 2 · Datos</p>
      <div className="flex flex-wrap gap-3">
        <div className="field field-grow">
          <label className="field-label" htmlFor="np-evento">Evento</label>
          <input
            id="np-evento"
            required
            maxLength={160}
            value={form.evento}
            onChange={(e) => setForm({ ...form, evento: e.target.value })}
            placeholder="Ej: Casamiento Pérez – Gómez"
          />
        </div>
        <div className="field field-grow">
          <label className="field-label" htmlFor="np-cliente">Cliente</label>
          <input
            id="np-cliente"
            required
            maxLength={160}
            value={form.cliente}
            onChange={(e) => setForm({ ...form, cliente: e.target.value })}
          />
        </div>
        <div className="field field-grow">
          <label className="field-label" htmlFor="np-empresa">Empresa / organizadora (opcional)</label>
          <input
            id="np-empresa"
            maxLength={160}
            value={form.empresa}
            onChange={(e) => setForm({ ...form, empresa: e.target.value })}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="np-fecha">Fecha del evento</label>
          <input
            id="np-fecha"
            type="date"
            required
            value={form.fecha}
            onChange={(e) => setForm({ ...form, fecha: e.target.value })}
          />
        </div>
        <div className="field field-narrow">
          <label className="field-label" htmlFor="np-validez">Validez (días)</label>
          <input
            id="np-validez"
            type="number"
            min={1}
            max={365}
            required
            value={form.validez}
            onChange={(e) => setForm({ ...form, validez: e.target.value })}
          />
        </div>
        <div className="field field-narrow">
          <label className="field-label" htmlFor="np-nro">Nº (opcional)</label>
          <input
            id="np-nro"
            maxLength={40}
            value={form.presupuestoNro}
            onChange={(e) => setForm({ ...form, presupuestoNro: e.target.value })}
          />
        </div>
        <div className="field field-grow">
          <span className="field-label">Forma de pago</span>
          <Select value={form.formaPago} onChange={(v) => setForm({ ...form, formaPago: v })} options={opcionesFormaPago} />
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error mt-4">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-neutral-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-neutral-500">
          Paso 2: en el editor cargás sectores e ítems, en pesos o dólares. El total lo calcula el sistema.
        </p>
        <button type="submit" className="btn btn-primary" disabled={guardando}>
          {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
          Crear y seguir al editor
        </button>
      </div>
    </form>
  );
}
