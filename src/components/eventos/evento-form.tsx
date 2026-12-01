"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Segmented } from "@/components/ui/segmented";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ESTADO_EVENTO } from "@/lib/estados";
import { formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";

type EventoFormProps = {
  evento?: {
    id: string;
    nombre: string;
    fecha: string;
    fechaFin?: string | null;
    tipo: string;
    cliente: string;
    estado: string;
    descripcion?: string | null;
    organizadora?: string | null;
    provincia?: string | null;
    localidad?: string | null;
    lugar?: string | null;
    direccion?: string | null;
    seguroBeneficiarios?: string | null;
    seguroContacto?: string | null;
    seguroRequisitos?: string | null;
    presupuestoTotal?: number | null;
    presupuestoNro?: string | null;
    formaPagoAcordada?: string | null;
    honorariosHC?: number | null;
    viaticosArmado?: number | null;
  };
  /** Con movimientos el evento no se puede eliminar (la API lo rechaza igual). */
  tieneMovimientos?: boolean;
};

const monto = (v: number | null | undefined) => (v != null ? formatMontoInput(String(v)) : "");

export function EventoForm({ evento, tieneMovimientos = false }: EventoFormProps) {
  const router = useRouter();
  const [confirmar, dialogo] = useConfirm();
  const [loading, setLoading] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    nombre: evento?.nombre ?? "",
    fecha: evento?.fecha?.slice(0, 10) ?? "",
    fechaFin: evento?.fechaFin?.slice(0, 10) ?? "",
    tipo: evento?.tipo ?? "CORPORATIVO",
    cliente: evento?.cliente ?? "",
    estado: evento?.estado ?? "BORRADOR",
    descripcion: evento?.descripcion ?? "",
    organizadora: evento?.organizadora ?? "",
    provincia: evento?.provincia ?? "",
    localidad: evento?.localidad ?? "",
    lugar: evento?.lugar ?? "",
    direccion: evento?.direccion ?? "",
    seguroBeneficiarios: evento?.seguroBeneficiarios ?? "",
    seguroContacto: evento?.seguroContacto ?? "",
    seguroRequisitos: evento?.seguroRequisitos ?? "",
    presupuestoTotal: monto(evento?.presupuestoTotal),
    presupuestoNro: evento?.presupuestoNro ?? "",
    formaPagoAcordada: evento?.formaPagoAcordada ?? "",
    honorariosHC: monto(evento?.honorariosHC),
    viaticosArmado: monto(evento?.viaticosArmado),
  });
  const set = (campo: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [campo]: v }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const montos = { presupuestoTotal: "Presupuesto total", honorariosHC: "Honorarios HC", viaticosArmado: "Viáticos armado" } as const;
    const normalizados: Record<string, string | null> = {};
    for (const [k, etiqueta] of Object.entries(montos)) {
      const texto = form[k as keyof typeof montos].trim();
      const n = texto ? normalizarMontoAr(texto) : null;
      if (texto && n === null && !/^0+([.,]0+)?$/.test(texto)) {
        setError(`${etiqueta}: el monto no es válido (ej. 1.500.000 o 1500000,50).`);
        return;
      }
      normalizados[k] = texto ? (n ?? "0") : null;
    }
    if (form.fechaFin && form.fecha && form.fechaFin < form.fecha) {
      setError("La fecha de fin no puede ser anterior a la del evento.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await fetch(evento ? `/api/eventos/${evento.id}` : "/api/eventos", {
        method: evento ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          fechaFin: form.fechaFin || null,
          ...normalizados,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar el evento");
      // Al crear, se va directo al evento para empezar a cargarle movimientos.
      router.push(`/eventos/${evento?.id ?? data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el evento");
      setLoading(false);
    }
  }

  async function eliminar() {
    if (!evento) return;
    const si = await confirmar({
      titulo: `¿Eliminar “${evento.nombre}”?`,
      detalle: "Los presupuestos vinculados quedan como presupuestos libres. No se puede deshacer.",
      confirmar: "Eliminar evento",
      peligro: true,
    });
    if (!si) return;
    setEliminando(true);
    setError("");
    try {
      const res = await fetch(`/api/eventos/${evento.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo eliminar el evento");
      router.push("/eventos");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el evento");
      setEliminando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="registro" noValidate>
      {dialogo}
      <header className="registro-header">
        <h2>{evento ? "Editar evento" : "Nuevo evento"}</h2>
      </header>

      <div className="registro-body">
        <p className="form-section">Datos del evento</p>
        <div className="registro-row">
          <Texto id="ev-nombre" label="Nombre del evento" grow value={form.nombre} onChange={set("nombre")} placeholder="Ej. Casamiento López · Martínez" required />
          <Texto id="ev-cliente" label="Cliente" value={form.cliente} onChange={set("cliente")} placeholder="Nombre del cliente" required />
          <Texto id="ev-organizadora" label="Organizadora" value={form.organizadora} onChange={set("organizadora")} placeholder="Opcional" />
        </div>
        <div className="registro-row">
          <div className="field field-narrow">
            <label htmlFor="ev-fecha" className="field-label">Fecha<span className="text-rose-500"> *</span></label>
            <input id="ev-fecha" type="date" required value={form.fecha} onChange={(e) => set("fecha")(e.target.value)} />
          </div>
          <div className="field field-narrow">
            <label htmlFor="ev-fechafin" className="field-label">Fecha de fin</label>
            <input id="ev-fechafin" type="date" min={form.fecha || undefined} value={form.fechaFin} onChange={(e) => set("fechaFin")(e.target.value)} />
          </div>
          <div className="field">
            <span className="field-label">Tipo</span>
            <Segmented
              ariaLabel="Tipo de evento"
              value={form.tipo}
              onChange={set("tipo")}
              options={[
                { value: "CORPORATIVO", label: "Corporativo" },
                { value: "PARTICULAR", label: "Particular" },
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="ev-estado" className="field-label">Estado</label>
            <select id="ev-estado" value={form.estado} onChange={(e) => set("estado")(e.target.value)}>
              {Object.entries(ESTADO_EVENTO).map(([v, { label }]) => (
                <option key={v} value={v}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="registro-row">
          <div className="field field-grow">
            <label htmlFor="ev-descripcion" className="field-label">Descripción</label>
            <input id="ev-descripcion" value={form.descripcion} placeholder="Opcional" onChange={(e) => set("descripcion")(e.target.value)} />
          </div>
        </div>

        <p className="form-section">Lugar e ingreso al predio</p>
        <div className="registro-row">
          <div className="field field-grow">
            <label htmlFor="ev-lugar" className="field-label">Lugar o predio</label>
            <input id="ev-lugar" maxLength={160} value={form.lugar} onChange={(e) => set("lugar")(e.target.value)} />
          </div>
          <div className="field field-grow">
            <label htmlFor="ev-direccion" className="field-label">Dirección</label>
            <input id="ev-direccion" maxLength={240} value={form.direccion} onChange={(e) => set("direccion")(e.target.value)} />
          </div>
          <Texto id="ev-provincia" label="Provincia" value={form.provincia} onChange={set("provincia")} placeholder="Ej. Buenos Aires" />
          <Texto id="ev-localidad" label="Localidad" value={form.localidad} onChange={set("localidad")} placeholder="Ej. Baradero" />
        </div>
        <div className="registro-row">
          <div className="field field-grow">
            <label htmlFor="ev-seguro-beneficiarios" className="field-label">Beneficiarios de la cláusula de no repetición</label>
            <textarea id="ev-seguro-beneficiarios" rows={3} maxLength={2000} placeholder="Una razón social y su CUIT por línea" value={form.seguroBeneficiarios} onChange={(e) => set("seguroBeneficiarios")(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ev-seguro-contacto" className="field-label">Correo para enviar documentación</label>
            <input id="ev-seguro-contacto" type="email" maxLength={254} value={form.seguroContacto} onChange={(e) => set("seguroContacto")(e.target.value)} />
          </div>
        </div>
        <div className="registro-row">
          <div className="field field-grow">
            <label htmlFor="ev-seguro-requisitos" className="field-label">Documentación requerida por el predio</label>
            <textarea id="ev-seguro-requisitos" rows={3} maxLength={4000} placeholder="Ej. Certificado de accidentes personales con nómina, comprobantes y seguro del vehículo" value={form.seguroRequisitos} onChange={(e) => set("seguroRequisitos")(e.target.value)} />
          </div>
        </div>

        <p className="form-section">Comercial</p>
        <div className="registro-row">
          <Monto id="ev-presupuesto" label="Presupuesto total" value={form.presupuestoTotal} onChange={set("presupuestoTotal")} />
          <Texto id="ev-nro" label="Presupuesto N°" narrow value={form.presupuestoNro} onChange={set("presupuestoNro")} placeholder="Ej. 06" />
          <Monto id="ev-honorarios" label="Honorarios HC" value={form.honorariosHC} onChange={set("honorariosHC")} />
          <Monto id="ev-viaticos" label="Viáticos armado" value={form.viaticosArmado} onChange={set("viaticosArmado")} />
        </div>
        <div className="registro-row">
          <Texto id="ev-formapago" label="Forma de pago acordada" grow value={form.formaPagoAcordada} onChange={set("formaPagoAcordada")} placeholder="Ej. 30% seña con factura, saldo en efectivo" />
        </div>
      </div>

      <footer className="registro-footer">
        <div className="min-h-5 text-[13px]" aria-live="polite">
          {error && <span className="font-medium text-rose-700">{error}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {evento && (
            <button
              type="button"
              onClick={eliminar}
              disabled={eliminando || tieneMovimientos}
              title={tieneMovimientos ? "Tiene movimientos: cambiale el estado en vez de eliminarlo" : undefined}
              className="rounded-md px-3 py-2 text-[13px] font-medium text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
            >
              {eliminando ? "Eliminando…" : "Eliminar evento"}
            </button>
          )}
          <button type="button" onClick={() => router.back()} className="btn btn-secondary h-10">
            Cancelar
          </button>
          <button type="submit" disabled={loading} className="btn btn-primary h-10">
            {loading && <LoadingSpinner className="h-4 w-4 text-white" />}
            {loading ? "Guardando…" : evento ? "Guardar cambios" : "Crear evento"}
          </button>
        </div>
      </footer>
    </form>
  );
}

function Texto({
  id,
  label,
  value,
  onChange,
  placeholder,
  grow,
  narrow,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  grow?: boolean;
  narrow?: boolean;
  required?: boolean;
}) {
  return (
    <div className={`field ${grow ? "field-grow" : ""} ${narrow ? "field-narrow" : ""}`}>
      <label htmlFor={id} className="field-label">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      <input id={id} value={value} required={required} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Monto({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="money-input">
        <span aria-hidden>$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onChange(formatMontoInput(value))}
        />
      </div>
    </div>
  );
}
