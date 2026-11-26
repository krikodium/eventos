"use client";

import { useMemo, useState } from "react";
import { formatMonto, formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Select } from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Badge } from "@/components/ui/estado-badge";
import {
  CANALES_PAGO,
  CANAL_PAGO_LABEL,
  CANAL_PAGO_LABEL_CORTO,
  aCanalPago,
  type CanalPago,
  type Moneda,
} from "@/lib/presupuestos/canal-pago";
import {
  importesLinea,
  margenPresupuesto,
  repartoPorCanal,
  resumenPresupuesto,
  totalesPorSector,
  type SectorConLineas,
} from "@/lib/presupuestos/importes";
import { ExportarPdf, type CabeceraPdf } from "./exportar-pdf";

export type LineaDTO = {
  id: string;
  sectorId: string;
  orden: number;
  item: string;
  descripcion: string | null;
  cantidad: number;
  costoUnitario: number;
  precioUnitario: number;
  moneda: string;
  canalPago: string;
  proveedorId: string | null;
  aprobadoCliente: boolean;
  deshabilitado: boolean;
  proveedor?: { id: string; nombre: string } | null;
};

export type SectorDTO = {
  id: string;
  nombre: string;
  orden: number;
  grupoOpcion: string | null;
  elegido: boolean;
  lineas: LineaDTO[];
};

/** Totales del servidor: string decimal por moneda ("1234.50"). */
export type TotalesDTO = { ARS: string; USD: string };

type Proveedor = { id: string; nombre: string };

const aMoneda = (m: string): Moneda => (m === "USD" ? "USD" : "ARS");
const money = (v: number, moneda: Moneda = "ARS") => formatMonto(v, moneda, { decimales: true });

/** ARS y, si hay, USD aparte. Nunca se suman entre sí. */
function MontoDual({ ars, usd }: { ars: number; usd: number }) {
  const hayUsd = Math.abs(usd) > 0.004;
  return (
    <span className="tabular-nums">
      {money(ars)}
      {hayUsd && <span className="ml-1.5 text-neutral-500">+ {money(usd, "USD")}</span>}
    </span>
  );
}

async function mensajeError(res: Response, porDefecto: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return typeof data?.error === "string" ? data.error : porDefecto;
}

/** Monto tipeado en formato AR ("45.000", "1500,5"); vacío o cero = "0". null si es inválido. */
function importeTipeado(texto: string): string | null {
  const t = texto.trim();
  if (t === "" || /^0+([.,]0+)?$/.test(t)) return "0";
  return normalizarMontoAr(t);
}

function montoParaInput(valor: number): string {
  return valor ? formatMontoInput(String(valor)) : "";
}

type FormState = {
  item: string;
  descripcion: string;
  cantidad: string;
  costoUnitario: string;
  precioUnitario: string;
  moneda: Moneda;
  canalPago: CanalPago;
  proveedorId: string;
};

const LINEA_VACIA: FormState = {
  item: "",
  descripcion: "",
  cantidad: "1",
  costoUnitario: "",
  precioUnitario: "",
  moneda: "ARS",
  canalPago: "EFECTIVO",
  proveedorId: "",
};

function formDesdeLinea(l: LineaDTO): FormState {
  return {
    item: l.item,
    descripcion: l.descripcion ?? "",
    cantidad: String(l.cantidad),
    costoUnitario: montoParaInput(l.costoUnitario),
    precioUnitario: montoParaInput(l.precioUnitario),
    moneda: aMoneda(l.moneda),
    canalPago: aCanalPago(l.canalPago),
    proveedorId: l.proveedorId ?? "",
  };
}

type RespuestaLinea = { linea: LineaDTO; totales: TotalesDTO };

/** Alta o edición de un ítem dentro de un sector. */
function FormLinea({
  sectorId,
  proveedores,
  linea,
  onGuardada,
  onCancelar,
}: {
  sectorId: string;
  proveedores: Proveedor[];
  /** Si viene, el formulario edita esa línea (PATCH) en vez de crear una. */
  linea?: LineaDTO;
  onGuardada: (r: RespuestaLinea) => void;
  onCancelar?: () => void;
}) {
  const [form, setForm] = useState<FormState>(linea ? formDesdeLinea(linea) : { ...LINEA_VACIA });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const idBase = `${linea?.id ?? sectorId}-linea`;

  const previo = useMemo(() => {
    const cantidad = Number(form.cantidad.replace(",", ".")) || 0;
    return {
      costo: cantidad * (Number(importeTipeado(form.costoUnitario)) || 0),
      cliente: cantidad * (Number(importeTipeado(form.precioUnitario)) || 0),
    };
  }, [form.cantidad, form.costoUnitario, form.precioUnitario]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!form.item.trim()) {
      setError("Poné un nombre al ítem.");
      return;
    }
    const costoUnitario = importeTipeado(form.costoUnitario);
    const precioUnitario = importeTipeado(form.precioUnitario);
    const cantidad = form.cantidad.trim().replace(",", ".");
    if (costoUnitario === null || precioUnitario === null) {
      setError("Costo o precio con formato no válido (ej. 45.000 o 1500,50).");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(cantidad) || Number(cantidad) <= 0) {
      setError("La cantidad debe ser mayor a cero, con hasta 2 decimales.");
      return;
    }
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(
        linea ? `/api/presupuestos/lineas/${linea.id}` : `/api/presupuestos/sectores/${sectorId}/lineas`,
        {
          method: linea ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            item: form.item,
            descripcion: form.descripcion || null,
            cantidad,
            costoUnitario,
            precioUnitario,
            moneda: form.moneda,
            canalPago: form.canalPago,
            proveedorId: form.proveedorId || null,
          }),
        }
      );
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo guardar el ítem"));
      onGuardada(await res.json());
      if (!linea) setForm({ ...LINEA_VACIA, moneda: form.moneda, canalPago: form.canalPago });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el ítem");
    } finally {
      setGuardando(false);
    }
  }

  const monedaForm = form.moneda;

  return (
    <form
      onSubmit={guardar}
      className={`border-t border-neutral-100 p-4 sm:px-5 ${linea ? "bg-accent-50/40" : "bg-neutral-50/70"}`}
      aria-label={linea ? `Editar ${linea.item}` : "Agregar ítem"}
    >
      <p className="form-section mb-3">{linea ? "Editar ítem" : "Agregar ítem"}</p>
      <div className="flex flex-wrap gap-3">
        <div className="field field-grow">
          <label className="field-label" htmlFor={`${idBase}-item`}>Ítem</label>
          <input
            id={`${idBase}-item`}
            value={form.item}
            onChange={(e) => setForm({ ...form, item: e.target.value })}
            placeholder="Ej: Alquiler de mesas"
            maxLength={200}
            required
          />
        </div>
        <div className="field field-narrow">
          <label className="field-label" htmlFor={`${idBase}-cant`}>Cantidad</label>
          <input
            id={`${idBase}-cant`}
            inputMode="decimal"
            autoComplete="off"
            value={form.cantidad}
            onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
            className="text-right tabular-nums"
          />
        </div>
        <div className="field field-narrow">
          <label className="field-label" htmlFor={`${idBase}-moneda`}>Moneda</label>
          <Select
            value={form.moneda}
            onChange={(v) => setForm({ ...form, moneda: aMoneda(v) })}
            options={[
              { value: "ARS", label: "ARS (pesos)" },
              { value: "USD", label: "USD (dólares)" },
            ]}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idBase}-costo`}>Costo unitario HC</label>
          <input
            id={`${idBase}-costo`}
            inputMode="decimal"
            autoComplete="off"
            value={form.costoUnitario}
            onChange={(e) => setForm({ ...form, costoUnitario: e.target.value })}
            onBlur={() => setForm((f) => ({ ...f, costoUnitario: formatMontoInput(f.costoUnitario) }))}
            placeholder="0"
            className="text-right tabular-nums"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idBase}-precio`}>Precio unitario al cliente</label>
          <input
            id={`${idBase}-precio`}
            inputMode="decimal"
            autoComplete="off"
            value={form.precioUnitario}
            onChange={(e) => setForm({ ...form, precioUnitario: e.target.value })}
            onBlur={() => setForm((f) => ({ ...f, precioUnitario: formatMontoInput(f.precioUnitario) }))}
            placeholder="0"
            className="text-right tabular-nums"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${idBase}-canal`}>Canal de pago al proveedor</label>
          <Select
            value={form.canalPago}
            onChange={(v) => setForm({ ...form, canalPago: aCanalPago(v) })}
            options={CANALES_PAGO.map((c) => ({ value: c, label: CANAL_PAGO_LABEL[c] }))}
          />
        </div>
        <div className="field field-grow">
          <label className="field-label" htmlFor={`${idBase}-prov`}>Proveedor (opcional)</label>
          <Select
            value={form.proveedorId}
            onChange={(v) => setForm({ ...form, proveedorId: v })}
            options={[
              { value: "", label: "Sin asignar" },
              ...proveedores.map((p) => ({ value: p.id, label: p.nombre })),
            ]}
          />
        </div>
        <div className="field field-grow">
          <label className="field-label" htmlFor={`${idBase}-desc`}>Descripción (opcional)</label>
          <input
            id={`${idBase}-desc`}
            value={form.descripcion}
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
            placeholder="Detalle para el cliente"
            maxLength={500}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-neutral-500" aria-live="polite">
          {previo.costo > 0 || previo.cliente > 0 ? (
            <>
              Suma <strong className="text-neutral-800">{money(previo.cliente, monedaForm)}</strong> al cliente y
              cuesta <strong className="text-neutral-800">{money(previo.costo, monedaForm)}</strong>
              {previo.cliente > 0 && (
                <> · margen {(((previo.cliente - previo.costo) / previo.cliente) * 100).toFixed(0)}%</>
              )}
            </>
          ) : (
            "Los importes se guardan con hasta 2 decimales, en la moneda elegida."
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {onCancelar && (
            <button type="button" onClick={onCancelar} className="btn btn-secondary btn-sm" disabled={guardando}>
              Cancelar
            </button>
          )}
          <button type="submit" disabled={guardando} className="btn btn-primary btn-sm">
            {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
            {linea ? "Guardar cambios" : "Agregar ítem"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error mt-3">
          {error}
        </p>
      )}
    </form>
  );
}

function FilaLinea({
  linea,
  ocupado,
  onEditar,
  onBorrar,
  onToggle,
}: {
  linea: LineaDTO;
  ocupado: boolean;
  onEditar: () => void;
  onBorrar: () => void;
  onToggle: () => void;
}) {
  const moneda = aMoneda(linea.moneda);
  const { costo, cliente } = importesLinea({
    cantidad: linea.cantidad,
    costoUnitario: linea.costoUnitario,
    precioUnitario: linea.precioUnitario,
    moneda,
    canalPago: linea.canalPago,
    deshabilitado: linea.deshabilitado,
  });
  const canal = aCanalPago(linea.canalPago);

  return (
    <div
      className={`grid grid-cols-2 items-center gap-x-3 gap-y-2 border-t border-neutral-100 px-4 py-3 text-sm sm:grid-cols-12 sm:px-5 ${
        linea.deshabilitado ? "bg-neutral-50/60" : "hover:bg-neutral-50/60"
      }`}
    >
      <div className="col-span-2 min-w-0 sm:col-span-5">
        <p
          className={`break-words font-medium ${
            linea.deshabilitado ? "text-neutral-500 line-through" : "text-neutral-900"
          }`}
        >
          {linea.item}
        </p>
        <p className="mt-0.5 text-xs text-neutral-500">
          <span className="tabular-nums">
            {String(linea.cantidad).replace(".", ",")} × {money(linea.precioUnitario, moneda)}
          </span>
          {linea.proveedor && ` · ${linea.proveedor.nombre}`}
        </p>
        {linea.descripcion && <p className="mt-0.5 break-words text-xs text-neutral-500">{linea.descripcion}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tono={canal === "A_DEFINIR" ? "warning" : "neutral"}>{CANAL_PAGO_LABEL_CORTO[canal]}</Badge>
          {moneda === "USD" && <Badge tono="accent">USD</Badge>}
          {linea.deshabilitado && <Badge>No suma</Badge>}
        </div>
      </div>

      <div className="text-left sm:col-span-2 sm:text-right">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Costo</p>
        <p className="tabular-nums text-neutral-700">{money(costo, moneda)}</p>
      </div>

      <div className="text-right sm:col-span-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Cliente</p>
        <p className="font-semibold tabular-nums text-neutral-950">{money(cliente, moneda)}</p>
      </div>

      <div className="col-span-2 flex flex-wrap justify-end gap-1 sm:col-span-3">
        <button type="button" onClick={onEditar} disabled={ocupado} className="btn btn-ghost btn-sm">
          Editar
        </button>
        <button type="button" onClick={onToggle} disabled={ocupado} className="btn btn-ghost btn-sm">
          {linea.deshabilitado ? "Activar" : "Desactivar"}
        </button>
        <button
          type="button"
          onClick={onBorrar}
          disabled={ocupado}
          className="btn btn-sm text-rose-600 hover:bg-rose-50"
          aria-label={`Quitar ${linea.item}`}
        >
          {ocupado ? <LoadingSpinner className="h-4 w-4" /> : "Quitar"}
        </button>
      </div>
    </div>
  );
}

export function EditorSectores({
  presupuestoId,
  sectoresIniciales,
  proveedores,
  totalesIniciales,
  cabecera,
}: {
  presupuestoId: string;
  sectoresIniciales: SectorDTO[];
  proveedores: Proveedor[];
  totalesIniciales: TotalesDTO;
  cabecera: CabeceraPdf;
}) {
  const [sectores, setSectores] = useState<SectorDTO[]>(sectoresIniciales);
  const [totales, setTotales] = useState<TotalesDTO>(totalesIniciales);
  const [nuevoSector, setNuevoSector] = useState({ nombre: "", grupoOpcion: "" });
  const [creando, setCreando] = useState(false);
  const [ocupados, setOcupados] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  // Sectores con el formulario de alta abierto. Un sector vacío lo muestra siempre.
  const [altaAbierta, setAltaAbierta] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [confirmar, dialogo] = useConfirm();

  const gruposExistentes = useMemo(
    () => [...new Set(sectores.map((s) => s.grupoOpcion).filter((g): g is string => !!g))],
    [sectores]
  );

  const paraCalculo: SectorConLineas[] = useMemo(
    () =>
      sectores.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        grupoOpcion: s.grupoOpcion,
        elegido: s.elegido,
        lineas: s.lineas.map((l) => ({
          cantidad: l.cantidad,
          costoUnitario: l.costoUnitario,
          precioUnitario: l.precioUnitario,
          moneda: aMoneda(l.moneda),
          canalPago: l.canalPago,
          deshabilitado: l.deshabilitado,
        })),
      })),
    [sectores]
  );

  const totalesSector = useMemo(() => totalesPorSector(paraCalculo), [paraCalculo]);
  const resumen = useMemo(() => resumenPresupuesto(totalesSector), [totalesSector]);
  const reparto = useMemo(() => repartoPorCanal(paraCalculo), [paraCalculo]);
  const margen = useMemo(() => margenPresupuesto(totalesSector), [totalesSector]);
  const totalArs = Number(totales.ARS);
  const totalUsd = Number(totales.USD);

  async function conOcupado(id: string, accion: () => Promise<void>) {
    setOcupados((prev) => new Set(prev).add(id));
    setError("");
    try {
      await accion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la acción");
    } finally {
      setOcupados((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  function reemplazarLinea(linea: LineaDTO) {
    setSectores((prev) =>
      prev.map((s) => ({ ...s, lineas: s.lineas.map((l) => (l.id === linea.id ? { ...l, ...linea } : l)) }))
    );
  }

  async function crearSector(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoSector.nombre.trim()) {
      setError("Poné un nombre al sector.");
      return;
    }
    setCreando(true);
    setError("");
    try {
      const res = await fetch(`/api/presupuestos/${presupuestoId}/sectores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: nuevoSector.nombre, grupoOpcion: nuevoSector.grupoOpcion || null }),
      });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo crear el sector"));
      const data: { sector: SectorDTO; totales: TotalesDTO } = await res.json();
      setSectores((prev) => [...prev, { ...data.sector, lineas: [] }]);
      setTotales(data.totales);
      setNuevoSector({ nombre: "", grupoOpcion: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el sector");
    } finally {
      setCreando(false);
    }
  }

  function elegirOpcion(sector: SectorDTO) {
    return conOcupado(sector.id, async () => {
      const res = await fetch(`/api/presupuestos/sectores/${sector.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ elegido: !sector.elegido }),
      });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo elegir la opción"));
      const data: { totales: TotalesDTO; sectores: { id: string; elegido: boolean }[] } = await res.json();
      // El servidor desmarca el resto del grupo: se toma su estado, no se adivina.
      const elegidos = new Map(data.sectores.map((s) => [s.id, s.elegido]));
      setSectores((prev) => prev.map((s) => ({ ...s, elegido: elegidos.get(s.id) ?? s.elegido })));
      setTotales(data.totales);
    });
  }

  async function borrarSector(sector: SectorDTO) {
    const si = await confirmar({
      titulo: `¿Eliminar el sector “${sector.nombre}”?`,
      detalle: sector.lineas.length
        ? `También se eliminan sus ${sector.lineas.length} ítems. Queda registrado en la auditoría.`
        : "Queda registrado en la auditoría.",
      confirmar: "Eliminar sector",
      peligro: true,
    });
    if (!si) return;
    await conOcupado(sector.id, async () => {
      const res = await fetch(`/api/presupuestos/sectores/${sector.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo eliminar el sector"));
      const data: { totales: TotalesDTO } = await res.json();
      setSectores((prev) => prev.filter((s) => s.id !== sector.id));
      setTotales(data.totales);
    });
  }

  async function borrarLinea(linea: LineaDTO) {
    const si = await confirmar({
      titulo: `¿Quitar “${linea.item}”?`,
      detalle: "El total se recalcula al instante. Si solo querés dejarlo afuera por ahora, usá Desactivar.",
      confirmar: "Quitar",
      peligro: true,
    });
    if (!si) return;
    await conOcupado(linea.id, async () => {
      const res = await fetch(`/api/presupuestos/lineas/${linea.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo quitar el ítem"));
      const data: { totales: TotalesDTO } = await res.json();
      setSectores((prev) => prev.map((s) => ({ ...s, lineas: s.lineas.filter((l) => l.id !== linea.id) })));
      setTotales(data.totales);
    });
  }

  function toggleLinea(linea: LineaDTO) {
    return conOcupado(linea.id, async () => {
      const res = await fetch(`/api/presupuestos/lineas/${linea.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deshabilitado: !linea.deshabilitado }),
      });
      if (!res.ok) throw new Error(await mensajeError(res, "No se pudo actualizar el ítem"));
      const data: RespuestaLinea = await res.json();
      reemplazarLinea(data.linea);
      setTotales(data.totales);
    });
  }

  const sinCostos = Object.values(reparto).every((m) => m.ARS === 0 && m.USD === 0);
  const gruposSinElegir = resumen.grupos.filter((g) => !g.opciones.some((o) => o.elegido));

  return (
    <div className="space-y-6">
      {dialogo}

      {/* Resumen vivo */}
      <section className="card overflow-hidden" aria-labelledby="resumen-presupuesto">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div>
            <p className="section-eyebrow">Resumen</p>
            <h2 id="resumen-presupuesto" className="text-base font-semibold text-neutral-950">
              Totales del presupuesto
            </h2>
          </div>
          <ExportarPdf cabecera={cabecera} sectores={sectores} totales={totales} />
        </div>

        <dl className="grid grid-cols-1 gap-px bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-white px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Total al cliente</dt>
            <dd className="mt-1 space-y-0.5 text-lg font-semibold tabular-nums text-neutral-950">
              <p>{money(totalArs)}</p>
              {totalUsd > 0 && <p>{money(totalUsd, "USD")}</p>}
            </dd>
            <p className="mt-1 text-xs text-neutral-500">Calculado y guardado por el servidor.</p>
          </div>
          <div className="bg-white px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Costo HC</dt>
            <dd className="mt-1 text-base font-semibold text-neutral-700">
              <MontoDual ars={margen.costo.ARS} usd={margen.costo.USD} />
            </dd>
          </div>
          <div className="bg-white px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Margen</dt>
            <dd className="mt-1 text-base font-semibold text-neutral-700">
              <MontoDual ars={margen.margen.ARS} usd={margen.margen.USD} />
            </dd>
          </div>
          <div className="bg-white px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Margen % (ARS)</dt>
            <dd className="mt-1 text-base font-semibold text-neutral-700">
              {margen.margenPct === null ? "—" : `${margen.margenPct.toFixed(0)}%`}
            </dd>
          </div>
        </dl>

        <div className="border-t border-neutral-100 px-5 py-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Cómo se paga a proveedores
          </p>
          {sinCostos ? (
            <p className="text-sm text-neutral-500">Todavía no hay costos cargados.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {CANALES_PAGO.map((canal) => {
                const m = reparto[canal];
                if (m.ARS === 0 && m.USD === 0) return null;
                return (
                  <span
                    key={canal}
                    className={`rounded-xl px-3 py-2 text-sm ${
                      canal === "A_DEFINIR" ? "bg-amber-50 text-amber-900" : "bg-neutral-100 text-neutral-800"
                    }`}
                  >
                    <span className="text-xs font-semibold">{CANAL_PAGO_LABEL[canal]}</span>{" "}
                    <strong className="font-semibold">
                      <MontoDual ars={m.ARS} usd={m.USD} />
                    </strong>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {resumen.hayOpciones && (
          <div className="border-t border-neutral-100 bg-neutral-50/60 px-5 py-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Alternativas</p>
            <div className="space-y-3">
              {resumen.grupos.map((g) => (
                <div key={g.grupo}>
                  <p className="mb-1.5 text-xs font-semibold text-neutral-700">{g.grupo}</p>
                  <ul className="space-y-1">
                    {g.opciones.map((o) => (
                      <li key={o.nombre} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-sm">
                        <span className={o.elegido ? "font-semibold text-neutral-950" : "text-neutral-600"}>
                          {o.nombre} {o.elegido && <Badge tono="success">Elegida</Badge>}
                        </span>
                        <span className="text-neutral-500">
                          total con esta opción <MontoDual ars={o.totalConBase.ARS} usd={o.totalConBase.USD} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {gruposSinElegir.length > 0 && (
              <p className="mt-3 text-xs text-amber-800">
                Sin elegir en {gruposSinElegir.map((g) => g.grupo).join(", ")}: el total al cliente no incluye esas
                alternativas hasta que elijas una.
              </p>
            )}
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {sectores.length === 0 && (
        <section className="card px-6 py-10 text-center">
          <h2 className="text-base font-semibold text-neutral-950">Todavía no hay sectores</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-neutral-500">
            Un sector agrupa ítems (Ambientación, Catering, Iluminación…). Creá el primero abajo y cargale los ítems con
            su costo y su precio al cliente, en pesos o dólares.
          </p>
        </section>
      )}

      {/* Sectores */}
      {sectores.map((sector) => {
        const total = totalesSector.find((t) => t.id === sector.id);
        const ocupado = ocupados.has(sector.id);
        return (
          <section key={sector.id} className="card overflow-hidden" aria-label={`Sector ${sector.nombre}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-words text-base font-semibold text-neutral-950">{sector.nombre}</h3>
                  {sector.grupoOpcion && <Badge tono="accent">Alternativa · {sector.grupoOpcion}</Badge>}
                  {sector.elegido && <Badge tono="success">Elegida</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {sector.lineas.length} {sector.lineas.length === 1 ? "ítem" : "ítems"}
                  {total && (
                    <>
                      {" · cliente "}
                      <MontoDual ars={total.cliente.ARS} usd={total.cliente.USD} />
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sector.grupoOpcion && (
                  <button
                    type="button"
                    onClick={() => elegirOpcion(sector)}
                    disabled={ocupado}
                    className="btn btn-secondary btn-sm"
                  >
                    {sector.elegido ? "Quitar elección" : "Elegir esta"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => borrarSector(sector)}
                  disabled={ocupado}
                  className="btn btn-sm text-rose-600 hover:bg-rose-50"
                >
                  {ocupado ? <LoadingSpinner className="h-4 w-4" /> : "Eliminar sector"}
                </button>
              </div>
            </div>

            {sector.lineas.map((linea) =>
              editando === linea.id ? (
                <FormLinea
                  key={linea.id}
                  sectorId={sector.id}
                  proveedores={proveedores}
                  linea={linea}
                  onCancelar={() => setEditando(null)}
                  onGuardada={(r) => {
                    reemplazarLinea(r.linea);
                    setTotales(r.totales);
                    setEditando(null);
                  }}
                />
              ) : (
                <FilaLinea
                  key={linea.id}
                  linea={linea}
                  ocupado={ocupados.has(linea.id)}
                  onEditar={() => setEditando(linea.id)}
                  onBorrar={() => borrarLinea(linea)}
                  onToggle={() => toggleLinea(linea)}
                />
              )
            )}
            {sector.lineas.length === 0 && (
              <p className="border-t border-neutral-100 px-5 py-4 text-sm text-neutral-500">
                Sin ítems todavía. Cargá el primero acá abajo.
              </p>
            )}

            {altaAbierta.has(sector.id) || sector.lineas.length === 0 ? (
              <FormLinea
                sectorId={sector.id}
                proveedores={proveedores}
                onCancelar={
                  sector.lineas.length > 0
                    ? () =>
                        setAltaAbierta((prev) => {
                          const next = new Set(prev);
                          next.delete(sector.id);
                          return next;
                        })
                    : undefined
                }
                onGuardada={(r) => {
                  setSectores((prev) =>
                    prev.map((s) => (s.id === sector.id ? { ...s, lineas: [...s.lineas, r.linea] } : s))
                  );
                  setTotales(r.totales);
                }}
              />
            ) : (
              <div className="border-t border-neutral-100 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAltaAbierta((prev) => new Set(prev).add(sector.id))}
                >
                  + Agregar ítem
                </button>
              </div>
            )}
          </section>
        );
      })}

      {/* Alta de sector */}
      <form
        onSubmit={crearSector}
        className="rounded-2xl border border-dashed border-neutral-300 bg-white/60 p-4 sm:p-5"
        aria-label="Nuevo sector"
      >
        <p className="form-section mb-3">Nuevo sector</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="field field-grow">
            <label className="field-label" htmlFor="nuevo-sector-nombre">Nombre</label>
            <input
              id="nuevo-sector-nombre"
              value={nuevoSector.nombre}
              onChange={(e) => setNuevoSector({ ...nuevoSector, nombre: e.target.value })}
              placeholder="Ej: Ambientación, Catering…"
              maxLength={80}
            />
          </div>
          <div className="field field-grow">
            <label className="field-label" htmlFor="nuevo-sector-grupo">Grupo de alternativas (opcional)</label>
            <input
              id="nuevo-sector-grupo"
              list="grupos-alternativas"
              value={nuevoSector.grupoOpcion}
              onChange={(e) => setNuevoSector({ ...nuevoSector, grupoOpcion: e.target.value })}
              placeholder="Ej: Menú"
              maxLength={80}
            />
            <datalist id="grupos-alternativas">
              {gruposExistentes.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
          <div className="field field-auto">
            <button type="submit" disabled={creando} className="btn btn-primary">
              {creando && <LoadingSpinner className="h-4 w-4 text-white" />}
              Agregar sector
            </button>
          </div>
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          Los sectores con el mismo grupo son alternativas: no se suman entre sí; al total entra la que elijas.
        </p>
      </form>
    </div>
  );
}
