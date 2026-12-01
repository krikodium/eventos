"use client";

import { hoyInput } from "@/lib/fechas";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Combobox, type ComboboxHandle } from "@/components/ui/combobox";
import { Segmented } from "@/components/ui/segmented";
import { TIPO_INGRESO, type TipoIngreso } from "@/lib/ingresos";
import { TIPO_TAREA, TAREAS_POR_DIA } from "@/lib/estados";
import { parseDias, parseMontoPositivo } from "@/lib/metodos-pago";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { montoSugeridoUtilero } from "@/lib/tarifas-utileros";
import {
  formatMonto,
  formatMontoInput,
  monedaDeMetodo,
  normalizarMontoAr,
  type Moneda,
} from "@/lib/montos-input";

/**
 * Único punto de carga de movimientos del evento.
 *
 * Está siempre abierto en la sección que corresponde: se elige el proveedor
 * (o utilero), se tipea el monto y Enter guarda. Sin pasos previos para
 * "abrir" el formulario ni elegir el tipo: la sección ya lo define.
 * Después de guardar, el foco vuelve al primer campo para cargar el siguiente.
 */

export type TipoMov = "INGRESO" | "PROVEEDOR" | "CAJA" | "UTILERO";

type Proveedor = { id: string; nombre: string; rubroId: string; rubroNombre: string };
type Utilero = {
  id: string;
  nombre: string;
  tarifaPorDia: number;
  tarifaArmado: number | null;
  tarifaDesarmeEvento: number | null;
  tarifaDesarmeDepo: number | null;
  tarifaGuardia: number | null;
};
export type CompromisoOpcion = {
  id: string;
  proveedorId: string;
  montoTotal: number;
  pagado: number;
  metodoPago: string;
  concepto: string | null;
  fechaVencimiento?: Date | null;
};

type Medio = "TRANSF" | "EFECTIVO";
type TipoMonetario = Exclude<TipoMov, "UTILERO">;

const TITULOS: Record<TipoMonetario, { titulo: string; boton: string }> = {
  PROVEEDOR: { titulo: "Registrar pago a proveedor", boton: "Registrar pago" },
  INGRESO: { titulo: "Registrar cobro del cliente", boton: "Registrar cobro" },
  CAJA: { titulo: "Movimiento de caja chica", boton: "Registrar movimiento" },
};

type TareaRegistrada = { utileroId: string; tipo: string };

type CargaRapidaProps = {
  compromisoInicial?: string;
  eventoId: string;
  tipo: TipoMov;
  proveedores: Proveedor[];
  utileros: Utilero[];
  tareasRegistradas?: TareaRegistrada[];
  puedeAgregarTareas?: boolean;
  puedeEditarTareas?: boolean;
  compromisos: CompromisoOpcion[];
  nombreUsuario: string;
  puedeCargarCompromiso: boolean;
  /** Número que le tocaría al próximo cobro de tipo PAGO. */
  proximoPago: number;
  /** Último TC usado (o el de respaldo del evento), para precargar pagos en USD. */
  tcSugerido: number | null;
};

async function enviarMovimientos(eventoId: string, movimientos: unknown[]) {
  const res = await fetch(`/api/eventos/${eventoId}/movimientos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ movimientos }),
  });
  if (res.ok) return;
  const data = await res.json().catch(() => ({}));
  throw new Error(typeof data?.error === "string" ? data.error : "No se pudo guardar");
}

export function CargaRapida(props: CargaRapidaProps) {
  if (props.tipo === "UTILERO") {
    return (
      <CargaTareasUtilero
        eventoId={props.eventoId}
        utileros={props.utileros}
        tareasRegistradas={props.tareasRegistradas ?? []}
        puedeAgregar={props.puedeAgregarTareas ?? true}
        puedeEditar={props.puedeEditarTareas ?? false}
      />
    );
  }
  return <CargaMonetaria {...props} tipo={props.tipo} />;
}

function CargaMonetaria({
  eventoId,
  tipo,
  proveedores,
  compromisos,
  nombreUsuario,
  puedeCargarCompromiso,
  proximoPago,
  tcSugerido,
  compromisoInicial,
}: Omit<CargaRapidaProps, "tipo" | "utileros" | "tareasRegistradas" | "puedeAgregarTareas" | "puedeEditarTareas"> & { tipo: TipoMonetario }) {
  const router = useRouter();
  const primerCampo = useRef<ComboboxHandle>(null);
  const montoRef = useRef<HTMLInputElement>(null);
  const tipoIngresoRef = useRef<HTMLDivElement>(null);

  const inicial = compromisos.find(c => c.id === compromisoInicial);
  const [proveedorId, setProveedorId] = useState(inicial?.proveedorId ?? "");
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState<Medio>(tipo === "CAJA" ? "EFECTIVO" : "TRANSF");
  const [moneda, setMoneda] = useState<Moneda>(inicial ? monedaDeMetodo(inicial.metodoPago) : "ARS");
  const [numeroFactura, setNumeroFactura] = useState("");
  const [fecha, setFecha] = useState(hoyInput);
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [concepto, setConcepto] = useState("");
  const [tipoIngreso, setTipoIngreso] = useState<TipoIngreso>("PAGO");
  const [sentido, setSentido] = useState<"EGRESO" | "INGRESO">("EGRESO");
  const [encargado, setEncargado] = useState(nombreUsuario);
  const [rol, setRol] = useState(ROL_MOVIMIENTO);
  const [compromisoId, setCompromisoId] = useState(inicial?.id ?? "");
  const [tipoCambio, setTipoCambio] = useState(() =>
    tcSugerido ? formatMontoInput(String(tcSugerido)) : ""
  );

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [ultimo, setUltimo] = useState("");

  const metodoPago = `${medio}_${moneda}`;
  const llevaFactura = (tipo === "PROVEEDOR" || tipo === "INGRESO") && medio === "TRANSF" && rol !== ROL_COMPROMISO;
  const montoNormalizado = normalizarMontoAr(monto);
  const montoInvalido = monto.trim() !== "" && montoNormalizado === null;
  const pideTc = moneda === "USD";
  const tcNormalizado = normalizarMontoAr(tipoCambio);
  const tcInvalido = pideTc && tipoCambio.trim() !== "" && tcNormalizado === null;
  const equivalenteArs =
    pideTc && montoNormalizado && tcNormalizado ? Number(montoNormalizado) * Number(tcNormalizado) : null;

  const opcionesProveedor = useMemo(
    () => proveedores.map((p) => ({ value: p.id, label: p.nombre, detail: p.rubroNombre })),
    [proveedores]
  );
  // Cotizaciones del proveedor elegido con saldo pendiente.
  const cotizacionesProveedor = useMemo(
    () =>
      compromisos.filter(
        (c) => c.proveedorId === proveedorId && c.montoTotal - c.pagado > 0.009
      ),
    [compromisos, proveedorId]
  );

  // Al elegir un proveedor con una única cotización abierta, el pago se imputa
  // ahí y hereda su moneda: es el caso normal y ahorra dos decisiones.
  useEffect(() => {
    if (tipo !== "PROVEEDOR" || rol !== ROL_MOVIMIENTO) return;
    if (cotizacionesProveedor.length === 1) {
      const c = cotizacionesProveedor[0];
      setCompromisoId(c.id);
      setMoneda(monedaDeMetodo(c.metodoPago));
    } else {
      setCompromisoId(actual => cotizacionesProveedor.some(c => c.id === actual) ? actual : "");
    }
  }, [cotizacionesProveedor, rol, tipo]);

  function limpiarTrasGuardar() {
    setMonto("");
    setNumeroFactura("");
    setFechaVencimiento("");
    setConcepto("");
    setCompromisoId("");
    setProveedorId("");
    if (tipo === "INGRESO") setTipoIngreso("PAGO");
  }

  function validar(): string | null {
    if (tipo === "PROVEEDOR" && !proveedorId) return "Elegí un proveedor.";
    if (!montoNormalizado) return "Ingresá un monto mayor a cero (ej. 150.000 o 1500,50).";
    if (tipo === "CAJA" && !encargado.trim()) return "Indicá quién maneja la caja.";
    if (tcInvalido) return "El tipo de cambio no es válido (ej. 1.215 o 1215,50).";
    return null;
  }

  function armarMovimiento() {
    const base = {
      tipo,
      monto: montoNormalizado,
      metodoPago,
      fecha,
      concepto: concepto.trim() || null,
      // Sin TC se guarda igual: los informes en pesos lo marcan como pendiente.
      tipoCambio: pideTc ? tcNormalizado : null,
    };
    if (tipo === "INGRESO") {
      return { ...base, tipoIngreso, numeroFactura: llevaFactura ? numeroFactura.trim() || null : null };
    }
    if (tipo === "PROVEEDOR") {
      const prov = proveedores.find((p) => p.id === proveedorId);
      return {
        ...base,
        proveedorId,
        rubroId: prov?.rubroId ?? "",
        rol,
        fechaVencimiento: rol === ROL_COMPROMISO ? fechaVencimiento || null : null,
        compromisoId: rol === ROL_MOVIMIENTO ? compromisoId || null : null,
        numeroFactura: llevaFactura ? numeroFactura.trim() || null : null,
      };
    }
    return { ...base, sentido, empleadaEncargada: encargado.trim() };
  }

  function resumenGuardado(): string {
    const importe = formatMonto(Number(montoNormalizado), moneda);
    if (tipo === "PROVEEDOR") {
      const nombre = proveedores.find((p) => p.id === proveedorId)?.nombre ?? "";
      return `${rol === ROL_COMPROMISO ? "Cotización" : "Pago"} a ${nombre} · ${importe}`;
    }
    if (tipo === "INGRESO") return `${TIPO_INGRESO[tipoIngreso]} · ${importe}`;
    return `${sentido === "EGRESO" ? "Salida" : "Entrada"} de caja · ${importe}`;
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const problema = validar();
    if (problema) {
      setError(problema);
      setUltimo("");
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await enviarMovimientos(eventoId, [armarMovimiento()]);
      setUltimo(resumenGuardado());
      limpiarTrasGuardar();
      router.refresh();
      requestAnimationFrame(() => {
        if (tipo === "PROVEEDOR") primerCampo.current?.focus();
        else if (tipo === "INGRESO") tipoIngresoRef.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
        else montoRef.current?.focus();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^Fila 1: /, "") : "No se pudo guardar");
      setUltimo("");
    } finally {
      setGuardando(false);
    }
  }

  const textos = TITULOS[tipo];
  const etiquetaPago = proximoPago > 1 ? `Pago ${proximoPago}` : "Pago";

  return (
    <form onSubmit={guardar} className="registro" noValidate aria-labelledby="registro-titulo">
      <header className="registro-header">
        <h2 id="registro-titulo">{rol === ROL_COMPROMISO ? "Registrar cotización" : textos.titulo}</h2>
        <p className="hidden text-[12px] text-neutral-400 sm:block">
          <kbd>Enter</kbd> guarda · <kbd>Tab</kbd> recorre la lista
        </p>
      </header>

      <div className="registro-body">
        {tipo === "PROVEEDOR" && puedeCargarCompromiso && <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented ariaLabel="Registrar como" value={rol} onChange={v => { setRol(v); setCompromisoId(""); setNumeroFactura(""); }} options={[{ value: ROL_MOVIMIENTO, label: "Pago realizado" }, { value: ROL_COMPROMISO, label: "Cotización / deuda" }]} />
          <p className="text-xs text-neutral-500">{rol === ROL_COMPROMISO ? "Definí el monto acordado y cuándo vence. Todavía no sale dinero." : "Registrá el dinero pagado y vinculalo a su cotización para descontar el saldo."}</p>
        </div>}
        {tipo === "PROVEEDOR" && rol === ROL_COMPROMISO && <div className="registro-row mb-4">
          <Field label="Fecha límite de pago" htmlFor="reg-vencimiento" hint="Opcional. Se puede ajustar después.">
            <input id="reg-vencimiento" type="date" min="2000-01-01" max="2100-12-31" value={fechaVencimiento} onChange={e => setFechaVencimiento(e.target.value)} />
          </Field>
        </div>}
        {/* Fila 1: quién / qué, cuánto, cuándo */}
        <div className="registro-row registro-row-main">
          {tipo === "PROVEEDOR" && (
            <Field label="Proveedor" htmlFor="reg-proveedor" grow>
              <Combobox
                ref={primerCampo}
                id="reg-proveedor"
                options={opcionesProveedor}
                value={proveedorId}
                onChange={setProveedorId}
                placeholder="Escribí para buscar…"
                onCommit={() => montoRef.current?.focus()}
                emptyLabel="Ningún proveedor coincide. Dalo de alta en Proveedores."
                invalid={Boolean(error) && !proveedorId}
              />
            </Field>
          )}

          {tipo === "INGRESO" && (
            <Field label="Concepto del cobro">
              <div ref={tipoIngresoRef}>
                <Segmented
                  ariaLabel="Concepto del cobro"
                  value={tipoIngreso}
                  onChange={setTipoIngreso}
                  options={[
                    { value: "SENA", label: TIPO_INGRESO.SENA },
                    { value: "ANTICIPO", label: TIPO_INGRESO.ANTICIPO },
                    { value: "PAGO", label: etiquetaPago },
                  ]}
                />
              </div>
            </Field>
          )}

          {tipo === "CAJA" && (
            <Field label="Movimiento">
              <Segmented
                ariaLabel="Sentido del movimiento"
                value={sentido}
                onChange={setSentido}
                options={[
                  { value: "EGRESO", label: "Sale de caja" },
                  { value: "INGRESO", label: "Entra a caja" },
                ]}
              />
            </Field>
          )}

          <Field
            label="Monto"
            htmlFor="reg-monto"
            hint={
              montoInvalido
                ? "Formato no válido"
                : montoNormalizado
                  ? formatMonto(Number(montoNormalizado), moneda, { decimales: true }) +
                    (equivalenteArs !== null ? ` ≈ ${formatMonto(equivalenteArs, "ARS")}` : "")
                  : undefined
            }
            hintTone={montoInvalido ? "danger" : "muted"}
          >
            <div className="money-input">
              <span aria-hidden>{moneda === "USD" ? "US$" : "$"}</span>
              <input
                ref={montoRef}
                id="reg-monto"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={monto}
                aria-invalid={montoInvalido || undefined}
                onChange={(e) => setMonto(e.target.value)}
                onBlur={() => setMonto((m) => formatMontoInput(m))}
              />
            </div>
          </Field>

          <Field label="Fecha" htmlFor="reg-fecha" narrow>
            <input id="reg-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Field>
        </div>

        {/* Fila 2: forma de pago y comprobante */}
        <div className="registro-row">
          <Field label="Forma de pago" auto>
            <div className="flex flex-wrap gap-2">
              <Segmented
                ariaLabel="Medio de pago"
                value={medio}
                onChange={(v) => {
                  setMedio(v);
                  if (v === "EFECTIVO") setNumeroFactura("");
                }}
                options={[
                  { value: "TRANSF", label: "Transferencia" },
                  { value: "EFECTIVO", label: "Efectivo" },
                ]}
              />
              <Segmented
                ariaLabel="Moneda"
                value={moneda}
                onChange={(m) => {
                  setMoneda(m);
                  // Una cotización solo recibe pagos en su moneda.
                  const c = compromisos.find((x) => x.id === compromisoId);
                  if (c && monedaDeMetodo(c.metodoPago) !== m) setCompromisoId("");
                }}
                options={[
                  { value: "ARS", label: "ARS" },
                  { value: "USD", label: "USD" },
                ]}
              />
            </div>
          </Field>

          {pideTc && (
            <Field
              label="TC del día"
              htmlFor="reg-tc"
              narrow
              hint={
                tcInvalido
                  ? "Formato no válido"
                  : tcNormalizado
                    ? "ARS por cada USD"
                    : "Sin TC no suma en los totales en pesos"
              }
              hintTone={tcInvalido || !tcNormalizado ? "warning" : "muted"}
            >
              <div className="money-input">
                <span aria-hidden>$</span>
                <input
                  id="reg-tc"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="1.200"
                  value={tipoCambio}
                  aria-invalid={tcInvalido || undefined}
                  onChange={(e) => setTipoCambio(e.target.value)}
                  onBlur={() => setTipoCambio((t) => formatMontoInput(t))}
                />
              </div>
            </Field>
          )}

          {(tipo === "PROVEEDOR" || tipo === "INGRESO") && rol !== ROL_COMPROMISO && (
            <Field
              label="N° de factura"
              htmlFor="reg-factura"
              hint={llevaFactura ? undefined : "Solo con transferencia"}
            >
              <input
                id="reg-factura"
                value={numeroFactura}
                maxLength={40}
                disabled={!llevaFactura}
                placeholder={llevaFactura ? "Ej. A-0001-00012345" : "—"}
                onChange={(e) => setNumeroFactura(e.target.value)}
              />
            </Field>
          )}

          <Field label="Concepto" htmlFor="reg-concepto" grow>
            <input
              id="reg-concepto"
              value={concepto}
              placeholder="Opcional"
              onChange={(e) => setConcepto(e.target.value)}
            />
          </Field>

          {tipo === "CAJA" && (
            <Field label="Encargado/a" htmlFor="reg-encargado">
              <input id="reg-encargado" value={encargado} onChange={(e) => setEncargado(e.target.value)} />
            </Field>
          )}
        </div>

        {/* Imputación a cotización: solo si el proveedor tiene alguna abierta. */}
        {tipo === "PROVEEDOR" && rol === ROL_MOVIMIENTO && cotizacionesProveedor.length > 0 && (
          <div className="registro-imputacion" role="group" aria-label="Imputar a cotización">
            <span className="text-[12px] font-medium text-neutral-500">Imputar a</span>
            {cotizacionesProveedor.map((c) => {
              const m = monedaDeMetodo(c.metodoPago);
              const saldo = c.montoTotal - c.pagado;
              const activo = compromisoId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => {
                    setCompromisoId(activo ? "" : c.id);
                    if (!activo) setMoneda(m);
                  }}
                  className={`chip ${activo ? "is-active" : ""}`}
                >
                  {c.concepto || "Cotización"} · saldo {formatMonto(saldo, m)}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={!compromisoId}
              onClick={() => setCompromisoId("")}
              className={`chip ${!compromisoId ? "is-active" : ""}`}
            >
              Pago suelto
            </button>
          </div>
        )}
      </div>

      <footer className="registro-footer">
        <div className="min-h-5 text-[13px]" aria-live="polite">
          {error ? (
            <span className="font-medium text-rose-700">{error}</span>
          ) : ultimo ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12 5 5 9-10" />
              </svg>
              {ultimo}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <button type="submit" disabled={guardando} className="btn btn-primary h-10">
            {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
            {guardando ? "Guardando…" : rol === ROL_COMPROMISO ? "Registrar cotización" : textos.boton}
          </button>
        </div>
      </footer>
    </form>
  );
}

type BorradorTarea = { activa: boolean; dias: string; montoManual: string | null };
const opcionesTarea = Object.entries(TIPO_TAREA).filter(([tipo]) => tipo !== "ARMADO");
const tareaInicial: BorradorTarea = { activa: false, dias: "1", montoManual: null };

function CargaTareasUtilero({
  eventoId,
  utileros,
  tareasRegistradas,
  puedeAgregar,
  puedeEditar,
}: {
  eventoId: string;
  utileros: Utilero[];
  tareasRegistradas: TareaRegistrada[];
  puedeAgregar: boolean;
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const primerCampo = useRef<ComboboxHandle>(null);
  const envioEnCurso = useRef(false);
  const [utileroId, setUtileroId] = useState("");
  const [borrador, setBorrador] = useState<Record<string, BorradorTarea>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ texto: string; campo?: string } | null>(null);
  const [ultimo, setUltimo] = useState("");

  const utilero = utileros.find((persona) => persona.id === utileroId);
  const opcionesUtilero = useMemo(() => utileros.map((persona) => ({ value: persona.id, label: persona.nombre })), [utileros]);
  const registradas = new Set(tareasRegistradas.filter((tarea) => tarea.utileroId === utileroId).map((tarea) => tarea.tipo));
  if (registradas.has("ARMADO")) registradas.add("ARMADO_1");
  const opciones = opcionesTarea.map(([tipo, etiqueta]) => ({
    tipo,
    etiqueta,
    registrada: registradas.has(tipo),
    habilitada: registradas.has(tipo) ? puedeEditar : puedeAgregar,
  }));
  const seleccionadas = opciones.flatMap(({ tipo, etiqueta, habilitada, registrada }) => {
    const tarea = borrador[tipo];
    if (!tarea?.activa || !habilitada) return [];
    const usaDias = TAREAS_POR_DIA.has(tipo);
    const dias = usaDias ? parseDias(tarea.dias) : 1;
    const sugerido = utilero && dias !== null ? montoSugeridoUtilero(utilero, tipo, dias) : null;
    const monto = tarea.montoManual ?? (sugerido === "0.00" ? "" : formatMontoInput(sugerido ?? ""));
    return [{ tipo, etiqueta, registrada, tarea, usaDias, dias, monto }];
  });

  function cambiarUtilero(id: string) {
    setUtileroId(id);
    setError(null);
    if (id === utileroId) return;
    setBorrador((actual) => Object.fromEntries(Object.entries(actual).map(([tipo, tarea]) => [tipo, { ...tarea, montoManual: null }])));
  }

  function actualizarTarea(tipo: string, cambios: Partial<BorradorTarea>) {
    setBorrador((actual) => ({ ...actual, [tipo]: { ...tareaInicial, ...actual[tipo], ...cambios } }));
    setError(null);
  }

  function marcarError(texto: string, campo?: string) {
    if (campo) document.getElementById(campo)?.focus();
    setUltimo("");
    setError({ texto, campo });
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (envioEnCurso.current) return;
    if (!utilero) {
      marcarError("Elegí un utilero.", "reg-utilero");
      return;
    }
    if (seleccionadas.length === 0) {
      const disponible = opciones.find(({ habilitada }) => habilitada);
      marcarError(
        disponible ? "Activá al menos una tarea." : "No hay tareas disponibles con tus permisos para este utilero.",
        disponible ? `reg-tarea-${disponible.tipo}` : "reg-utilero",
      );
      return;
    }

    const movimientos = [];
    for (const fila of seleccionadas) {
      const monto = normalizarMontoAr(fila.monto);
      if (fila.dias === null) {
        marcarError(`${fila.etiqueta} admite entre ½ y 60 días, en pasos de medio día.`, `reg-dias-${fila.tipo}`);
        return;
      }
      if (monto === null || parseMontoPositivo(monto) === null) {
        marcarError(`Ingresá un monto válido mayor a cero para ${fila.etiqueta}.`, `reg-monto-${fila.tipo}`);
        return;
      }
      movimientos.push({ tipo: "UTILERO", utileroId, tipoTarea: fila.tipo, dias: fila.dias, monto });
    }

    envioEnCurso.current = true;
    setGuardando(true);
    setError(null);
    setUltimo("");
    try {
      await enviarMovimientos(eventoId, movimientos);
      setUltimo(`${movimientos.length === 1 ? "1 tarea guardada" : `${movimientos.length} tareas guardadas`} para ${utilero.nombre}.`);
      setUtileroId("");
      setBorrador({});
      router.refresh();
      requestAnimationFrame(() => primerCampo.current?.focus());
    } catch (err) {
      const texto = err instanceof Error ? err.message : "No se pudieron guardar las tareas";
      const fila = texto.match(/^Fila (\d+): /);
      const tarea = fila && seleccionadas[Number(fila[1]) - 1];
      marcarError(fila && tarea ? `${tarea.etiqueta}. ${texto.slice(fila[0].length)}` : texto);
    } finally {
      envioEnCurso.current = false;
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="registro" noValidate aria-labelledby="registro-tareas-titulo" aria-busy={guardando}>
      <header className="registro-header">
        <h2 id="registro-tareas-titulo">Cargar tareas de utilero</h2>
      </header>
      <fieldset className="registro-body min-w-0" disabled={guardando}>
        <div className="registro-row max-w-md">
          <Field label="Utilero" htmlFor="reg-utilero" grow>
            <Combobox ref={primerCampo} id="reg-utilero" options={opcionesUtilero} value={utileroId} onChange={cambiarUtilero}
              placeholder="Escribí para buscar…" invalid={error?.campo === "reg-utilero"} />
          </Field>
        </div>
        <div role="group" aria-labelledby="selector-tareas-titulo" className="mt-4">
          <p id="selector-tareas-titulo" className="field-label">Elegí una o más tareas</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {opciones.map(({ tipo, etiqueta, habilitada, registrada }) => {
              const activa = habilitada && Boolean(borrador[tipo]?.activa);
              return (
                <button key={tipo} id={`reg-tarea-${tipo}`} type="button" aria-pressed={activa} disabled={!habilitada}
                  className={`chip min-h-9 ${activa ? "is-active" : ""}`} onClick={() => actualizarTarea(tipo, { activa: !activa })}>
                  {etiqueta}{registrada && !habilitada && " · Cargada"}
                </button>
              );
            })}
          </div>
        </div>

        {seleccionadas.length > 0 && (
          <div className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200">
            {seleccionadas.map(({ tipo, etiqueta, registrada, tarea, usaDias, monto }) => (
              <div key={tipo} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,6rem)_minmax(0,11rem)] sm:items-center">
                <div>
                  <p className="text-sm font-medium text-neutral-900">{etiqueta}</p>
                  {registrada && <p className="text-xs text-neutral-500">Ya cargada. Al guardar se actualiza.</p>}
                </div>
                {usaDias && (
                  <Field label="Días" htmlFor={`reg-dias-${tipo}`}>
                    <input id={`reg-dias-${tipo}`} type="number" inputMode="decimal" min="0.5" max="60" step="0.5"
                      aria-label={`Días de ${etiqueta}`} aria-invalid={error?.campo === `reg-dias-${tipo}` || undefined}
                      value={tarea.dias} onChange={(e) => actualizarTarea(tipo, { dias: e.target.value })} />
                  </Field>
                )}
                <div className="sm:col-start-3">
                  <Field label="Monto en ARS" htmlFor={`reg-monto-${tipo}`}>
                    <div className="money-input">
                      <span aria-hidden>$</span>
                      <input id={`reg-monto-${tipo}`} inputMode="decimal" autoComplete="off" placeholder="0"
                        aria-label={`Monto en ARS de ${etiqueta}`} aria-invalid={error?.campo === `reg-monto-${tipo}` || undefined}
                        value={monto} onChange={(e) => actualizarTarea(tipo, { montoManual: e.target.value })}
                        onBlur={() => {
                          if (tarea.montoManual !== null) {
                            const formateado = formatMontoInput(tarea.montoManual);
                            if (formateado !== tarea.montoManual) actualizarTarea(tipo, { montoManual: formateado });
                          }
                        }} />
                    </div>
                  </Field>
                </div>
              </div>
            ))}
          </div>
        )}
      </fieldset>
      <footer className="registro-footer">
        <div className="min-h-5 text-[13px]" aria-live="polite">
          {error && <span className="font-medium text-rose-700">{error.texto}</span>}
          {ultimo && <span className="font-medium text-emerald-700">{ultimo}</span>}
        </div>
        <button type="submit" disabled={guardando} className="btn btn-primary h-10">
          {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
          {guardando ? "Guardando…" : seleccionadas.length === 1 ? "Guardar tarea" : `Guardar${seleccionadas.length ? ` ${seleccionadas.length}` : ""} tareas`}
        </button>
      </footer>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  hintTone = "muted",
  grow,
  narrow,
  auto,
  children,
}: {
  label: string;
  auto?: boolean;
  htmlFor?: string;
  hint?: string;
  hintTone?: "muted" | "danger" | "warning";
  grow?: boolean;
  narrow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`field ${grow ? "field-grow" : ""} ${narrow ? "field-narrow" : ""} ${auto ? "field-auto" : ""}`}>
      {htmlFor ? (
        <label htmlFor={htmlFor} className="field-label">
          {label}
        </label>
      ) : (
        <span className="field-label">{label}</span>
      )}
      {children}
      {hint && (
        <span
          className={`field-hint ${hintTone === "danger" ? "is-danger" : hintTone === "warning" ? "is-warning" : ""}`}
        >
          {hint}
        </span>
      )}
    </div>
  );
}
