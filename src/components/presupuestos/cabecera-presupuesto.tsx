"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, EstadoEventoBadge } from "@/components/ui/estado-badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { FORMAS_PAGO } from "@/lib/presupuestos/cabecera";

export type CabeceraDTO = {
  id: string;
  evento: string;
  cliente: string;
  empresa: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  validez: number;
  presupuestoNro: string | null;
  formaPago: string | null;
};

type EventoVinculado = { id: string; nombre: string; estado: string } | null;

function fechaVisible(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

async function mensajeError(res: Response, porDefecto: string) {
  const data = await res.json().catch(() => ({}));
  return typeof data?.error === "string" ? data.error : porDefecto;
}

/** Datos del presupuesto + su relación con el evento (o la acción de crearlo). */
export function CabeceraPresupuesto({
  presupuesto,
  evento,
  pendienteConversion,
}: {
  presupuesto: CabeceraDTO;
  evento: EventoVinculado;
  pendienteConversion: boolean;
}) {
  const router = useRouter();
  const [confirmar, dialogo] = useConfirm();
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState(() => ({
    evento: presupuesto.evento,
    cliente: presupuesto.cliente,
    empresa: presupuesto.empresa ?? "",
    fecha: presupuesto.fecha,
    validez: String(presupuesto.validez),
    presupuestoNro: presupuesto.presupuestoNro ?? "",
    formaPago: presupuesto.formaPago ?? "",
  }));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [estadoEvento, setEstadoEvento] = useState("BORRADOR");
  const [creandoEvento, setCreandoEvento] = useState(false);
  const [errorEvento, setErrorEvento] = useState("");

  const opcionesFormaPago = [
    { value: "", label: "Sin definir" },
    ...FORMAS_PAGO.map((f) => ({ value: f, label: f })),
    // Un valor viejo fuera de la lista se conserva como opción.
    ...(form.formaPago && !(FORMAS_PAGO as readonly string[]).includes(form.formaPago)
      ? [{ value: form.formaPago, label: form.formaPago }]
      : []),
  ];

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(`/api/presupuestos/${presupuesto.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          empresa: form.empresa || null,
          presupuestoNro: form.presupuestoNro || null,
          formaPago: form.formaPago || null,
        }),
      });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudieron guardar los datos"));
      setEditando(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los datos");
    } finally {
      setGuardando(false);
    }
  }

  async function crearEvento() {
    const si = await confirmar({
      titulo: "¿Crear el evento desde este presupuesto?",
      detalle: `Se crea “${presupuesto.evento}” para ${presupuesto.cliente} con el total vigente del presupuesto, y quedan vinculados.`,
      confirmar: "Crear evento",
    });
    if (!si) return;
    setCreandoEvento(true);
    setErrorEvento("");
    try {
      const res = await fetch(`/api/presupuestos/${presupuesto.id}/crear-evento`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: estadoEvento }),
      });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo crear el evento"));
      router.refresh();
    } catch (err) {
      setErrorEvento(err instanceof Error ? err.message : "No se pudo crear el evento");
    } finally {
      setCreandoEvento(false);
    }
  }

  return (
    <section className="card overflow-hidden" aria-label="Datos del presupuesto">
      {dialogo}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Datos */}
        <div className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="section-eyebrow mb-0">Datos del presupuesto</p>
            {!editando && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditando(true)}>
                Editar datos
              </button>
            )}
          </div>

          {editando ? (
            <form onSubmit={guardar} className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <div className="field field-grow">
                  <label className="field-label" htmlFor="cab-evento">Evento</label>
                  <input id="cab-evento" required maxLength={160} value={form.evento} onChange={(e) => setForm({ ...form, evento: e.target.value })} />
                </div>
                <div className="field field-grow">
                  <label className="field-label" htmlFor="cab-cliente">Cliente</label>
                  <input id="cab-cliente" required maxLength={160} value={form.cliente} onChange={(e) => setForm({ ...form, cliente: e.target.value })} />
                </div>
                <div className="field field-grow">
                  <label className="field-label" htmlFor="cab-empresa">Empresa / organizadora</label>
                  <input id="cab-empresa" maxLength={160} value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="cab-fecha">Fecha</label>
                  <input id="cab-fecha" type="date" required value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
                </div>
                <div className="field field-narrow">
                  <label className="field-label" htmlFor="cab-validez">Validez (días)</label>
                  <input id="cab-validez" type="number" min={1} max={365} required value={form.validez} onChange={(e) => setForm({ ...form, validez: e.target.value })} />
                </div>
                <div className="field field-narrow">
                  <label className="field-label" htmlFor="cab-nro">Nº de presupuesto</label>
                  <input id="cab-nro" maxLength={40} value={form.presupuestoNro} onChange={(e) => setForm({ ...form, presupuestoNro: e.target.value })} />
                </div>
                <div className="field field-grow">
                  <span className="field-label">Forma de pago</span>
                  <Select value={form.formaPago} onChange={(v) => setForm({ ...form, formaPago: v })} options={opcionesFormaPago} />
                </div>
              </div>
              {error && <p role="alert" className="form-error">{error}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditando(false)} disabled={guardando}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={guardando}>
                  {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
                  Guardar datos
                </button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
              {[
                ["Cliente", presupuesto.cliente],
                ["Empresa", presupuesto.empresa ?? "—"],
                ["Fecha", fechaVisible(presupuesto.fecha)],
                ["Validez", `${presupuesto.validez} días`],
                ["Nº", presupuesto.presupuestoNro ?? "—"],
                ["Forma de pago", presupuesto.formaPago ?? "—"],
              ].map(([label, valor]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</dt>
                  <dd className="mt-0.5 break-words font-medium text-neutral-900">{valor}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {/* Relación con el evento */}
        <div className="border-t border-neutral-100 bg-neutral-50/70 p-5 lg:border-l lg:border-t-0">
          <p className="section-eyebrow">Evento</p>
          {evento ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/eventos/${evento.id}`} className="break-words text-base font-semibold text-neutral-950 hover:text-accent-700">
                  {evento.nombre}
                </Link>
                <EstadoEventoBadge estado={evento.estado} />
              </div>
              <p className="text-sm text-neutral-500">
                Este presupuesto es una versión del evento. Lo pagado a proveedores se cruza con sus movimientos.
              </p>
              <Link href={`/eventos/${evento.id}`} className="btn btn-secondary btn-sm">
                Ver evento →
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-neutral-950">Sin evento</h2>
                <Badge tono="warning">Presupuesto libre</Badge>
              </div>
              <p className="text-sm text-neutral-500">
                Cuando el cliente confirme, creá el evento desde acá: copia cliente, fecha, Nº y el total vigente, y
                quedan vinculados.
              </p>
              {pendienteConversion ? (
                <p className="text-sm text-amber-800">Primero convertí los ítems del generador viejo.</p>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="field field-grow">
                    <span className="field-label">Estado inicial del evento</span>
                    <Select
                      value={estadoEvento}
                      onChange={setEstadoEvento}
                      options={[
                        { value: "BORRADOR", label: "Borrador" },
                        { value: "CONFIRMADO", label: "Confirmado" },
                        { value: "EN_CURSO", label: "En curso" },
                      ]}
                    />
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={crearEvento} disabled={creandoEvento}>
                    {creandoEvento && <LoadingSpinner className="h-4 w-4 text-white" />}
                    Crear evento
                  </button>
                </div>
              )}
              {errorEvento && <p role="alert" className="form-error">{errorEvento}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
