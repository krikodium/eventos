"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { KpiBand } from "@/components/ui/kpi-band";
import { Segmented } from "@/components/ui/segmented";
import { CERO, decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { TIPO_TAREA } from "@/lib/estados";
import { fechaArgentina } from "@/lib/fechas";
import { formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";
import { HistorialEvento } from "./historial-evento";

type EventoResumen = { id: string; nombre: string; cliente: string; fecha: string; estado: string };
type TareaUtilero = { id: string; tipo: string; dias: number; monto: number; evento: EventoResumen };
type AsignacionUtilero = {
  eventoId: string;
  anticipo: number;
  montoTransferencia: number | null;
  montoEfectivo: number | null;
  evento: EventoResumen;
};

export type UtileroHistorial = {
  id: string;
  nombre: string;
  tarifaPorDia: number;
  tarifaArmado: number | null;
  tarifaGuardia: number | null;
  tarifaDesarmeEvento: number | null;
  tarifaDesarmeDepo: number | null;
  tareas: TareaUtilero[];
  asignaciones: AsignacionUtilero[];
};

const SERVICIOS = [
  { campo: "tarifaPorDia", nombre: "Día de evento" },
  { campo: "tarifaArmado", nombre: "Armado" },
  { campo: "tarifaGuardia", nombre: "Guardia" },
  { campo: "tarifaDesarmeEvento", nombre: "Desarme en evento" },
  { campo: "tarifaDesarmeDepo", nombre: "Desarme en depósito" },
] as const;

type CampoTarifa = (typeof SERVICIOS)[number]["campo"];
type Tab = "resumen" | "historial" | "cotizacion";
type TarifasForm = { nombre: string } & Record<CampoTarifa, string>;

const CANTIDADES_INICIALES: Record<CampoTarifa, number> = {
  tarifaPorDia: 1,
  tarifaArmado: 0,
  tarifaGuardia: 0,
  tarifaDesarmeEvento: 0,
  tarifaDesarmeDepo: 0,
};

const fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" });

function tarifasForm(utilero?: UtileroHistorial): TarifasForm {
  const texto = (campo: CampoTarifa) => {
    const valor = utilero?.[campo];
    return valor == null ? "" : formatMontoInput(String(valor));
  };
  return {
    nombre: utilero?.nombre ?? "",
    tarifaPorDia: texto("tarifaPorDia"),
    tarifaArmado: texto("tarifaArmado"),
    tarifaGuardia: texto("tarifaGuardia"),
    tarifaDesarmeEvento: texto("tarifaDesarmeEvento"),
    tarifaDesarmeDepo: texto("tarifaDesarmeDepo"),
  };
}

function tarifaApi(texto: string, etiqueta: string) {
  const valor = texto.trim();
  if (!valor) return null;
  if (/^0+([.,]0+)?$/.test(valor)) return "0";
  const monto = normalizarMontoAr(valor);
  if (monto === null) throw new Error(`${etiqueta}: ingresá un monto válido en pesos.`);
  return monto;
}

function historialPorEvento(utilero: UtileroHistorial) {
  const eventos = new Map<string, { evento: EventoResumen; tareas: TareaUtilero[]; registrado: typeof CERO }>();
  for (const asignacion of utilero.asignaciones) {
    eventos.set(asignacion.eventoId, {
      evento: asignacion.evento,
      tareas: [],
      registrado: decimalEvento(asignacion.anticipo)
        .add(decimalEvento(asignacion.montoTransferencia ?? 0))
        .add(decimalEvento(asignacion.montoEfectivo ?? 0)),
    });
  }
  for (const tarea of utilero.tareas) {
    const item = eventos.get(tarea.evento.id) ?? { evento: tarea.evento, tareas: [], registrado: CERO };
    item.tareas.push(tarea);
    eventos.set(tarea.evento.id, item);
  }
  return [...eventos.values()]
    .map((item) => ({
      ...item,
      total: item.tareas.reduce((suma, tarea) => suma.add(decimalEvento(tarea.monto)), CERO),
    }))
    .sort((a, b) => b.evento.fecha.localeCompare(a.evento.fecha));
}

export function UtilerosWorkspace({
  initialUtileros,
  initialSelectedId,
  puedeEditar,
}: {
  initialUtileros: UtileroHistorial[];
  initialSelectedId?: string;
  puedeEditar: boolean;
}) {
  const [utileros, setUtileros] = useState(initialUtileros);
  const [seleccionId, setSeleccionId] = useState(() =>
    initialUtileros.find((u) => u.id === initialSelectedId)?.id ?? initialUtileros[0]?.id
  );
  const [tab, setTab] = useState<Tab>("resumen");
  const [busqueda, setBusqueda] = useState("");
  const [busquedaHistorial, setBusquedaHistorial] = useState("");
  const [cantidades, setCantidades] = useState(CANTIDADES_INICIALES);
  const [estadoCopia, setEstadoCopia] = useState<"copiada" | "error" | null>(null);
  const [form, setForm] = useState<{ id?: string; tarifas: TarifasForm } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const listaRef = useRef<HTMLHeadingElement>(null);
  const fichaRef = useRef<HTMLHeadingElement>(null);

  const seleccionado = utileros.find((u) => u.id === seleccionId);
  const historial = useMemo(() => seleccionado && puedeEditar ? historialPorEvento(seleccionado) : [], [seleccionado, puedeEditar]);
  const consultaHistorial = busquedaHistorial.trim().toLocaleLowerCase("es-AR");
  const historialFiltrado = historial.filter(({ evento, tareas }) =>
    [evento.nombre, evento.cliente, ...tareas.map((tarea) => TIPO_TAREA[tarea.tipo] ?? tarea.tipo)]
      .some((valor) => valor.toLocaleLowerCase("es-AR").includes(consultaHistorial))
  );
  const consulta = busqueda.trim().toLocaleLowerCase("es-AR");
  const filtrados = utileros.filter((u) => u.nombre.toLocaleLowerCase("es-AR").includes(consulta));
  const cotizacion = seleccionado ? SERVICIOS.map(({ campo, nombre }) => {
    const tarifa = decimalEvento(seleccionado[campo] ?? seleccionado.tarifaPorDia);
    const cantidad = cantidades[campo];
    return {
      campo, nombre, tarifa, cantidad,
      heredada: seleccionado[campo] === null,
      subtotal: decimalEvento(tarifa.mul(cantidad).toString()),
    };
  }) : [];
  const totalCotizacion = cotizacion.reduce((total, fila) => total.add(fila.subtotal), CERO);

  function mostrarFicha(id: string) {
    setSeleccionId(id);
    setTab("resumen");
    setBusquedaHistorial("");
    setCantidades(CANTIDADES_INICIALES);
    setEstadoCopia(null);
    const url = new URL(window.location.href);
    url.searchParams.set("utilero", id);
    window.history.replaceState(null, "", url);
    if (window.matchMedia("(width < 80rem)").matches) {
      window.requestAnimationFrame(() => fichaRef.current?.focus());
    }
  }

  function abrirForm(utilero?: UtileroHistorial) {
    setError("");
    setForm({ id: utilero?.id, tarifas: tarifasForm(utilero) });
  }

  async function guardarUtilero(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!puedeEditar || !form) return;
    const { id, tarifas } = form;
    setError("");
    setGuardando(true);
    try {
      const body = {
        nombre: tarifas.nombre.trim(),
        ...Object.fromEntries(SERVICIOS.map(({ campo, nombre }) => [campo, tarifaApi(tarifas[campo], nombre)])),
      };
      const respuesta = await fetch(id ? `/api/utileros/${id}` : "/api/utileros", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error ?? "No se pudo guardar el utilero.");
      setUtileros((actuales) => {
        const actualizados = id
          ? actuales.map((u) => u.id === id ? { ...u, ...datos } : u)
          : [...actuales, { ...datos, tareas: [], asignaciones: [] }];
        return actualizados.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      });
      setForm(null);
      if (!id) {
        setBusqueda("");
        mostrarFicha(datos.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el utilero.");
    } finally {
      setGuardando(false);
    }
  }

  async function copiarCotizacion() {
    if (!seleccionado) return;
    const detalle = cotizacion.filter((fila) => fila.cantidad > 0).map((fila) =>
      `${fila.nombre}: ${fila.cantidad} × ${importeEvento(fila.tarifa, "ARS")} = ${importeEvento(fila.subtotal, "ARS")}`
    );
    try {
      await navigator.clipboard.writeText([
        `Cotización de ${seleccionado.nombre} (ARS)`,
        ...detalle,
        `Total estimado: ${importeEvento(totalCotizacion, "ARS")}`,
      ].join("\n"));
      setEstadoCopia("copiada");
    } catch {
      setEstadoCopia("error");
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[280px_minmax(0,1fr)] xl:items-start">
      <section className="min-w-0 space-y-3 xl:sticky xl:top-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 ref={listaRef} tabIndex={-1} className="scroll-mt-[calc(var(--app-header-h)+1rem)] text-lg font-semibold text-neutral-950">Equipo</h2>
          {puedeEditar && <Button onClick={() => abrirForm()}>Nuevo</Button>}
        </div>
        <input type="search" aria-label="Buscar utilero" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre" />
        <div className="surface max-h-80 divide-y divide-border-subtle overflow-y-auto px-2 py-1 xl:max-h-[60vh]">
          {filtrados.map((utilero) => (
            <div key={utilero.id} className="py-1">
              <Button
                variant="ghost"
                aria-pressed={seleccionId === utilero.id}
                onClick={() => mostrarFicha(utilero.id)}
                className={`w-full justify-start text-left ${seleccionId === utilero.id ? "bg-surface-active! text-accent-700!" : ""}`}
              >
                <span className="min-w-0 truncate">{utilero.nombre}</span>
              </Button>
            </div>
          ))}
          {!filtrados.length && <EmptyState compact title={utileros.length ? "Sin coincidencias" : "Todavía no hay utileros"} />}
        </div>
      </section>

      {seleccionado && (
        <section className="min-w-0 space-y-5">
          <Button variant="ghost" className="xl:hidden" onClick={() => listaRef.current?.focus()}>Volver al listado</Button>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 ref={fichaRef} tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--app-header-h)+1rem)] wrap-anywhere text-2xl font-semibold text-neutral-950">
              {seleccionado.nombre}
            </h2>
            {puedeEditar && <Button variant="secondary" onClick={() => abrirForm(seleccionado)}>Editar ficha y tarifas</Button>}
          </div>
          {puedeEditar && (
            <KpiBand label="Resumen del utilero" className="[&_dd]:[overflow-wrap:anywhere]" items={[
              { label: "Eventos", value: historial.length },
              { label: "Tareas", value: seleccionado.tareas.length },
              { label: "Trabajo cotizado", value: importeEvento(historial.reduce((total, item) => total.add(item.total), CERO), "ARS"), hint: "ARS" },
              { label: "Pagos registrados", value: importeEvento(historial.reduce((total, item) => total.add(item.registrado), CERO), "ARS"), hint: "ARS" },
            ]} />
          )}
          <Segmented<Tab>
            ariaLabel="Secciones del utilero"
            value={tab}
            onChange={setTab}
            className="max-w-full flex-wrap [&_button]:min-h-10"
            options={[
              { value: "resumen", label: "Tarifas" },
              ...(puedeEditar ? [{ value: "historial" as const, label: `Historial (${historial.length})` }] : []),
              { value: "cotizacion", label: "Cotización" },
            ]}
          />

          {tab === "resumen" && (
            <div className={puedeEditar ? "grid gap-5 lg:grid-cols-2" : "space-y-4"}>
              <section className="min-w-0 space-y-3">
                <SectionHeading title="Tarifas vigentes" description="Valores en pesos argentinos." />
                <dl className="surface divide-y divide-border-subtle px-4">
                  {cotizacion.map((fila) => (
                    <div key={fila.campo} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
                      <dt>
                        {fila.nombre}
                        {fila.heredada && <span className="block text-xs text-neutral-500">Usa la tarifa de día de evento</span>}
                      </dt>
                      <dd className="font-semibold tabular-nums">{importeEvento(fila.tarifa, "ARS")}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              {puedeEditar && (
                <section className="min-w-0 space-y-3">
                  <SectionHeading title="Últimos eventos" />
                  <div className="surface divide-y divide-border-subtle px-4">
                    {historial.slice(0, 4).map((item) => (
                      <Link key={item.evento.id} href={`/eventos/${item.evento.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 hover:text-accent-700">
                        <span className="min-w-0 wrap-anywhere text-sm font-medium">
                          {item.evento.nombre}
                          <span className="block text-xs text-neutral-500">{fechaCorta.format(new Date(`${fechaArgentina(new Date(item.evento.fecha))}T12:00:00`))} · {item.evento.cliente}</span>
                        </span>
                        <span className="text-sm font-semibold tabular-nums">{importeEvento(item.total, "ARS")}</span>
                      </Link>
                    ))}
                    {!historial.length && <EmptyState compact title="Sin eventos registrados" />}
                  </div>
                  {historial.length > 4 && <Button variant="ghost" onClick={() => setTab("historial")}>Ver historial completo</Button>}
                </section>
              )}
            </div>
          )}

          {puedeEditar && tab === "historial" && (
            <section className="space-y-3">
              <SectionHeading title="Historial de eventos y tareas" description="Los importes y pagos de utileros se registran en ARS." />
              <input type="search" aria-label="Buscar en el historial" value={busquedaHistorial} onChange={(e) => setBusquedaHistorial(e.target.value)} placeholder="Evento, cliente o tarea" className="max-w-md" />
              <div className="surface">
                {historialFiltrado.map((item, index) => (
                  <HistorialEvento key={item.evento.id} item={item} defaultOpen={historialFiltrado.length === 1 || (index === 0 && Boolean(consultaHistorial))} />
                ))}
                {!historialFiltrado.length && <EmptyState compact title={historial.length ? "Sin coincidencias" : "Sin eventos registrados"} />}
              </div>
            </section>
          )}

          {tab === "cotizacion" && (
            <section className="space-y-3">
              <SectionHeading
                title="Cotización orientativa"
                description="Calculá un estimado en pesos con las tarifas vigentes."
                actions={<Button variant="secondary" onClick={copiarCotizacion} disabled={!totalCotizacion.gt(0)}>{estadoCopia === "copiada" ? "Cotización copiada" : "Copiar detalle"}</Button>}
              />
              {estadoCopia === "error" && <Alert tone="danger">No se pudo copiar la cotización.</Alert>}
              <div className="table-wrap">
                <table className="table table-stack">
                  <thead><tr><th>Trabajo</th><th className="num">Tarifa</th><th>Cantidad</th><th className="num">Subtotal</th></tr></thead>
                  <tbody>
                    {cotizacion.map((fila) => (
                      <tr key={fila.campo}>
                        <td data-primary>{fila.nombre}</td>
                        <td data-label="Tarifa" className="num">{importeEvento(fila.tarifa, "ARS")}</td>
                        <td data-label="Cantidad">
                          <input
                            aria-label={`Cantidad de ${fila.nombre.toLocaleLowerCase("es-AR")}`}
                            type="number"
                            min="0"
                            step="1"
                            value={fila.cantidad}
                            onChange={(e) => {
                              const cantidad = e.target.valueAsNumber;
                              setCantidades({ ...cantidades, [fila.campo]: Number.isFinite(cantidad) ? Math.max(0, cantidad) : 0 });
                              setEstadoCopia(null);
                            }}
                            className="max-w-24"
                          />
                        </td>
                        <td data-label="Subtotal" className="num">{importeEvento(fila.subtotal, "ARS")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="surface-footer flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Total estimado</span>
                  <strong className="tabular-nums">{importeEvento(totalCotizacion, "ARS")}</strong>
                </div>
              </div>
            </section>
          )}
        </section>
      )}

      <Dialog
        open={puedeEditar && form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Editar ficha y tarifas" : "Nuevo utilero"}
        description="Las tarifas específicas vacías usan el valor del día de evento."
        dismissible={!guardando}
        footer={<>
          <Button variant="secondary" onClick={() => setForm(null)} disabled={guardando}>Cancelar</Button>
          <Button form="tarifas-form" type="submit" loading={guardando}>Guardar utilero</Button>
        </>}
      >
        {form && (
          <form id="tarifas-form" onSubmit={guardarUtilero} className="grid gap-4 sm:grid-cols-2">
            {error && <Alert tone="danger" className="sm:col-span-2">{error}</Alert>}
            <Field label="Nombre" required className="sm:col-span-2">
              <input value={form.tarifas.nombre} onChange={(e) => setForm({ ...form, tarifas: { ...form.tarifas, nombre: e.target.value } })} />
            </Field>
            {SERVICIOS.map(({ campo, nombre }) => (
              <Field key={campo} label={`${nombre} (ARS)`} required={campo === "tarifaPorDia"}>
                <input
                  inputMode="decimal"
                  value={form.tarifas[campo]}
                  onChange={(e) => setForm({ ...form, tarifas: { ...form.tarifas, [campo]: e.target.value } })}
                  onBlur={(e) => setForm({ ...form, tarifas: { ...form.tarifas, [campo]: formatMontoInput(e.target.value) } })}
                />
              </Field>
            ))}
          </form>
        )}
      </Dialog>
    </div>
  );
}
