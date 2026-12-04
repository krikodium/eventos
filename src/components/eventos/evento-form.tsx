"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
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
    fecha: evento?.fecha ?? "",
    fechaFin: evento?.fechaFin ?? "",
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
    if (loading || eliminando) return;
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
    <form onSubmit={handleSubmit} className="surface">
      {dialogo}
      <div className="registro-body">
        <p className="form-section">Datos del evento</p>
        <div className="registro-row">
          <Texto id="ev-nombre" label="Nombre del evento" grow value={form.nombre} onChange={set("nombre")} placeholder="Ej. Casamiento López · Martínez" required />
          <Texto id="ev-cliente" label="Cliente" value={form.cliente} onChange={set("cliente")} placeholder="Nombre del cliente" required />
          <Texto id="ev-organizadora" label="Organizadora" value={form.organizadora} onChange={set("organizadora")} placeholder="Opcional" />
        </div>
        <div className="registro-row">
          <Field label="Fecha" className="field field-narrow" required>
            <input id="ev-fecha" type="date" required value={form.fecha} onChange={(e) => set("fecha")(e.target.value)} />
          </Field>
          <Field label="Fecha de fin" className="field field-narrow">
            <input id="ev-fechafin" type="date" min={form.fecha || undefined} value={form.fechaFin} onChange={(e) => set("fechaFin")(e.target.value)} />
          </Field>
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
          <Field label="Estado" className="field">
            <select id="ev-estado" value={form.estado} onChange={(e) => set("estado")(e.target.value)}>
              {Object.entries(ESTADO_EVENTO).map(([v, { label }]) => (
                <option key={v} value={v}>{label}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="registro-row">
          <Field label="Descripción" className="field field-grow">
            <input id="ev-descripcion" value={form.descripcion} placeholder="Opcional" onChange={(e) => set("descripcion")(e.target.value)} />
          </Field>
        </div>

        <p className="form-section">Lugar e ingreso al predio</p>
        <div className="registro-row">
          <Field label="Lugar o predio" className="field field-grow">
            <input id="ev-lugar" maxLength={160} value={form.lugar} onChange={(e) => set("lugar")(e.target.value)} />
          </Field>
          <Field label="Dirección" className="field field-grow">
            <input id="ev-direccion" maxLength={240} value={form.direccion} onChange={(e) => set("direccion")(e.target.value)} />
          </Field>
          <Texto id="ev-provincia" label="Provincia" value={form.provincia} onChange={set("provincia")} placeholder="Ej. Buenos Aires" />
          <Texto id="ev-localidad" label="Localidad" value={form.localidad} onChange={set("localidad")} placeholder="Ej. Baradero" />
        </div>
        <div className="registro-row">
          <Field label="Beneficiarios de la cláusula de no repetición" className="field field-grow">
            <textarea id="ev-seguro-beneficiarios" rows={3} maxLength={2000} placeholder="Una razón social y su CUIT por línea" value={form.seguroBeneficiarios} onChange={(e) => set("seguroBeneficiarios")(e.target.value)} />
          </Field>
          <Field label="Correo para enviar documentación" className="field">
            <input id="ev-seguro-contacto" type="email" maxLength={254} value={form.seguroContacto} onChange={(e) => set("seguroContacto")(e.target.value)} />
          </Field>
        </div>
        <div className="registro-row">
          <Field label="Documentación requerida por el predio" className="field field-grow">
            <textarea id="ev-seguro-requisitos" rows={3} maxLength={4000} placeholder="Ej. Certificado de accidentes personales con nómina, comprobantes y seguro del vehículo" value={form.seguroRequisitos} onChange={(e) => set("seguroRequisitos")(e.target.value)} />
          </Field>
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

      <footer className="surface-footer flex flex-wrap items-center justify-end gap-3 py-4">
        {error && <Alert tone="danger" className="w-full">{error}</Alert>}
        {evento && (
          <Button variant="danger" onClick={eliminar} loading={eliminando}
            disabled={loading || tieneMovimientos}
            title={tieneMovimientos ? "El evento tiene movimientos registrados" : undefined}>
            Eliminar evento
          </Button>
        )}
        <Button variant="secondary" href={evento ? "/eventos/" + evento.id : "/eventos"}>Cancelar</Button>
        <Button type="submit" loading={loading} disabled={eliminando}>
          {evento ? "Guardar cambios" : "Crear evento"}
        </Button>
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
    <Field label={label} required={required} className={grow ? "field field-grow" : narrow ? "field field-narrow" : "field"}>
      <input id={id} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
    </Field>
  );
}

function Monto({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label + " (ARS)"} className="field">
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className="text-right tabular-nums"
        placeholder="0"
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={() => onChange(formatMontoInput(value))}
      />
    </Field>
  );
}
