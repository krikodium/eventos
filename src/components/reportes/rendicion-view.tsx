"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SectionHeading } from "@/components/layout/section-heading";
import { Segmented } from "@/components/ui/segmented";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiBand } from "@/components/ui/kpi-band";
import { fechaArgentina, hoyInput } from "@/lib/fechas";
import { equivalenteCobro } from "@/lib/detalle-evento";
import { TIPO_INGRESO, normalizarTipoIngreso } from "@/lib/ingresos";
import { TIPO_TAREA, estadoEvento } from "@/lib/estados";
import { monedaDeMetodo } from "@/lib/montos-input";
import type { EventoRendicion, Rendicion } from "@/lib/rendicion";

type Detalle = {
  ingresos: Array<{
    eventoId: string;
    fecha: string;
    tipo: string;
    concepto: string | null;
    metodoPago: string;
    numeroFactura: string | null;
    tipoCambio?: number | null;
    monto: number;
  }>;
  pagos: Array<{
    eventoId: string;
    fecha: string;
    rubro: string;
    proveedor: string;
    concepto: string | null;
    metodoPago: string;
    numeroFactura: string | null;
    tipoCambio?: number | null;
    monto: number;
  }>;
  utileros: Array<{ eventoId: string; utilero: string; tarea: string; dias: number; monto: number }>;
  caja: Array<{
    eventoId: string;
    fecha: string;
    concepto: string | null;
    metodoPago: string;
    empleadaEncargada: string;
    tipoCambio?: number | null;
    monto: number;
  }>;
};

type Respuesta = Rendicion & { anio: number; anios: number[]; verPresupuesto: boolean; detalle: Detalle };

type Valores = Pick<
  EventoRendicion,
  "presupuesto" | "cobrado" | "costoPorRubro" | "utileros" | "cajaChica" | "costoTotal" | "resultado" | "resultadoPresupuestado" | "margen"
>;

type Fila = {
  key: string;
  label: string;
  valor: (e: Valores) => number | null;
  tipo?: "total" | "resultado" | "pct";
};

/** Una columna de la matriz: un evento o un mes. */
type Columna = {
  key: string;
  titulo: ReactNode;
  tituloTexto: string;
  valores: Valores;
  /** Con USD sin TC: se ve, pero no suma al total. */
  excluido: boolean;
};

type Vista = "eventos" | "meses";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const METODO: Record<string, string> = {
  TRANSF_ARS: "Transferencia ARS",
  TRANSF_USD: "Transferencia USD",
  EFECTIVO_ARS: "Efectivo ARS",
  EFECTIVO_USD: "Efectivo USD",
};

const num = (v: number) => v.toLocaleString("es-AR", { maximumFractionDigits: 2 });

function celda(v: number | null, tipo?: Fila["tipo"]) {
  // En resultados y márgenes, 0 es un dato: "—" queda solo para lo que no se pudo calcular.
  if (v === null || (v === 0 && tipo !== "resultado" && tipo !== "pct")) return <span className="cell-muted">—</span>;
  const texto = tipo === "pct" ? (v * 100).toFixed(1) + "%" : "$ " + num(v);
  return <span className={v < 0 ? "cell-neg" : undefined}>{texto}</span>;
}

const fechaCorta = (iso: string) =>
  new Date(`${fechaArgentina(new Date(iso))}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function RendicionView() {
  const [anio, setAnio] = useState(() => Number(hoyInput().slice(0, 4)));
  const [respuesta, setRespuesta] = useState<{ anio: number; data?: Respuesta; error?: string } | null>(null);
  const [errorExportacion, setErrorExportacion] = useState("");
  const [exportando, setExportando] = useState(false);
  const [vista, setVista] = useState<Vista>("eventos");
  const data = respuesta?.anio === anio ? respuesta.data : undefined;
  const cargando = respuesta?.anio !== anio;
  const error = (respuesta?.anio === anio ? respuesta.error : undefined) || errorExportacion;

  // Se recalcula sola al cambiar el año: no hay botón "Generar".
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/reportes/rendicion?anio=${anio}`, { signal: controller.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error ?? "No se pudo cargar la rendición");
        if (!controller.signal.aborted) setRespuesta({ anio, data: body });
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setRespuesta({ anio, error: e instanceof Error ? e.message : "No se pudo cargar la rendición." });
        }
      });
    return () => controller.abort();
  }, [anio]);

  const filasIngresos: Fila[] = [
    // Sin permiso de montos de presupuesto, la API los manda en 0: no se muestran.
    ...(data?.verPresupuesto ? [{ key: "presupuesto", label: "Presupuestado", valor: (e: Valores) => e.presupuesto }] : []),
    { key: "cobrado", label: "Cobrado", valor: (e) => e.cobrado, tipo: "total" },
  ];
  const filasCosto: Fila[] = [
    ...(data?.rubros ?? []).map((r) => ({
      key: `r-${r.id}`,
      label: r.nombre,
      valor: (e: Valores) => e.costoPorRubro[r.id] ?? 0,
    })),
    { key: "utileros", label: "Utileros", valor: (e) => e.utileros },
    { key: "caja", label: "Caja chica", valor: (e) => e.cajaChica },
    { key: "costo", label: "Total costo de ventas", valor: (e) => e.costoTotal, tipo: "total" },
  ];
  const filasResultado: Fila[] = [
    { key: "res", label: "Resultado (cobrado − costo)", valor: (e) => e.resultado, tipo: "resultado" },
    ...(data?.verPresupuesto ? [{ key: "resp", label: "Resultado presupuestado", valor: (e: Valores) => e.resultadoPresupuestado, tipo: "resultado" as const }] : []),
    { key: "margen", label: "Margen sobre cobrado", valor: (e) => e.margen, tipo: "pct" },
  ];

  const columnasEventos = (d: Respuesta): Columna[] =>
    d.eventos.map((e) => ({
      key: e.id,
      tituloTexto: `${e.nombre} ${fechaCorta(e.fecha)}`,
      titulo: (
        <Link href={`/eventos/${e.id}`} className="rendicion-evento flex min-h-10 flex-col justify-center" title={`${e.cliente} · ${estadoEvento(e.estado).label}`}>
          <span className="cell-main cell-truncate">{e.nombre}</span>
          <span className="cell-sub">
            {fechaCorta(e.fecha)}
            {e.movimientosUsdSinTc > 0 && <span className="ml-1 text-amber-800">· falta TC</span>}
          </span>
        </Link>
      ),
      valores: e,
      excluido: e.movimientosUsdSinTc > 0,
    }));

  const columnasMeses = (d: Respuesta): Columna[] =>
    d.meses.map((m) => ({
      key: `m${m.mes}`,
      tituloTexto: `${MESES[m.mes - 1]} ${d.anio}`,
      titulo: (
        <span className="block">
          {MESES[m.mes - 1]}
          <span className="cell-sub">
            {m.eventosIncluidos + m.eventosExcluidos === 0
              ? "sin eventos"
              : `${m.eventosIncluidos} evento${m.eventosIncluidos === 1 ? "" : "s"}`}
            {m.eventosExcluidos > 0 && <span className="ml-1 text-amber-800">· {m.eventosExcluidos} sin TC</span>}
          </span>
        </span>
      ),
      valores: m,
      excluido: false,
    }));

  async function exportar() {
    if (!data) return;
    setErrorExportacion("");
    setExportando(true);
    try {
      const XLSX = (await import("xlsx")).default;
      const wb = XLSX.utils.book_new();
      const nombreEvento = new Map(data.eventos.map((e) => [e.id, e.nombre]));
      const tcEvento = new Map(data.eventos.map((e) => [e.id, e.tipoCambioUsd]));
      // TC efectivo: el del movimiento o el de respaldo del evento. null = sin convertir.
      const tcDe = (m: { eventoId: string; metodoPago: string; tipoCambio?: number | null }) => {
        if (monedaDeMetodo(m.metodoPago) !== "USD") return null;
        const tc = [m.tipoCambio, tcEvento.get(m.eventoId)].find((valor) => typeof valor === "number" && Number.isFinite(valor) && valor > 0);
        return tc ?? null;
      };
      const enPesos = (m: { eventoId: string; metodoPago: string; monto: number; tipoCambio?: number | null }) =>
        equivalenteCobro(m.monto, m.metodoPago, tcDe(m))?.toNumber() ?? null;
      const FMT = '"$" #,##0.00';

      // Matrices: "Costo de ventas" por evento (como la planilla) y resumen mensual.
      const matriz = (columnas: Columna[], nombre: string) => {
        const fila = (f: Fila) => [f.label, ...columnas.map((c) => f.valor(c.valores)), f.valor(data.total)];
        const aoa: (string | number | null)[][] = [
          [`Rendición EVENTOS ${data.anio} — importes en ARS`],
          [],
          ["", ...columnas.map((c) => c.tituloTexto), "TOTAL"],
          ["INGRESOS (VENTAS)"],
          ...filasIngresos.map(fila),
          [],
          ["COSTO DE VENTAS"],
          ...filasCosto.map(fila),
          [],
          ["RESULTADO"],
          ...filasResultado.map(fila),
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const rango = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
        for (let r = 0; r <= rango.e.r; r++) {
          const esMargen = aoa[r]?.[0] === "Margen sobre cobrado";
          for (let c = 1; c <= rango.e.c; c++) {
            const ref = XLSX.utils.encode_cell({ r, c });
            if (ws[ref]?.t === "n") ws[ref].z = esMargen ? "0.0%" : FMT;
          }
        }
        ws["!cols"] = [{ wch: 30 }, ...columnas.map(() => ({ wch: 18 })), { wch: 20 }];
        XLSX.utils.book_append_sheet(wb, ws, nombre);
      };
      matriz(columnasEventos(data), "Costo de ventas");
      matriz(columnasMeses(data), "Resumen mensual");

      const hoja = (filas: Record<string, string | number | null>[], nombre: string, montoCols: string[]) => {
        const s = XLSX.utils.json_to_sheet(filas);
        const keys = Object.keys(filas[0] ?? {});
        const r = XLSX.utils.decode_range(s["!ref"] ?? "A1");
        for (const col of montoCols) {
          const c = keys.indexOf(col);
          if (c < 0) continue;
          for (let i = 1; i <= r.e.r; i++) {
            const ref = XLSX.utils.encode_cell({ r: i, c });
            if (s[ref]?.t === "n") s[ref].z = "#,##0.00";
          }
        }
        s["!cols"] = keys.map((k) => ({ wch: Math.max(12, k.length + 2) }));
        XLSX.utils.book_append_sheet(wb, s, nombre);
      };

      hoja(
        data.detalle.ingresos.map((i) => ({
          Fecha: fechaCorta(i.fecha),
          Evento: nombreEvento.get(i.eventoId) ?? "",
          Concepto: TIPO_INGRESO[normalizarTipoIngreso(i.tipo)],
          Detalle: i.concepto,
          "Forma de pago": METODO[i.metodoPago] ?? i.metodoPago,
          Factura: i.numeroFactura,
          Moneda: monedaDeMetodo(i.metodoPago),
          Monto: i.monto,
          TC: tcDe(i),
          "Monto ARS": enPesos(i),
        })),
        "Ingresos (ventas)",
        ["Monto", "Monto ARS"]
      );
      hoja(
        data.detalle.pagos.map((p) => ({
          Fecha: fechaCorta(p.fecha),
          Evento: nombreEvento.get(p.eventoId) ?? "",
          Rubro: p.rubro,
          Proveedor: p.proveedor,
          Concepto: p.concepto,
          "Forma de pago": METODO[p.metodoPago] ?? p.metodoPago,
          Factura: p.numeroFactura,
          Moneda: monedaDeMetodo(p.metodoPago),
          Monto: p.monto,
          TC: tcDe(p),
          "Monto ARS": enPesos(p),
        })),
        "Pagos a proveedores",
        ["Monto", "Monto ARS"]
      );
      hoja(
        data.detalle.utileros.map((u) => ({
          Evento: nombreEvento.get(u.eventoId) ?? "",
          Utilero: u.utilero,
          Tarea: TIPO_TAREA[u.tarea] ?? u.tarea,
          Días: u.dias,
          Monto: u.monto,
        })),
        "Utileros",
        ["Monto"]
      );
      hoja(
        data.detalle.caja.map((c) => ({
          Fecha: fechaCorta(c.fecha),
          Evento: nombreEvento.get(c.eventoId) ?? "",
          Concepto: c.concepto,
          Encargado: c.empleadaEncargada,
          Moneda: monedaDeMetodo(c.metodoPago),
          Monto: c.monto,
          TC: tcDe(c),
          "Monto ARS": enPesos(c),
        })),
        "Caja chica",
        ["Monto", "Monto ARS"]
      );

      XLSX.writeFile(wb, `rendicion-eventos-${data.anio}.xlsx`);
    } catch {
      setErrorExportacion("No se pudo exportar el Excel.");
    } finally {
      setExportando(false);
    }
  }

  const excluidos = data?.eventos.filter((e) => e.movimientosUsdSinTc > 0) ?? [];
  const columnas = data ? (vista === "meses" ? columnasMeses(data) : columnasEventos(data)) : [];
  const t = data?.total;

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="rend-anio" className="text-[13px] font-medium text-neutral-600">
            Año
          </label>
          <select
            id="rend-anio"
            value={anio}
            onChange={(e) => { setAnio(Number(e.target.value)); setErrorExportacion(""); }}
            className="max-w-28"
          >
            {([...new Set([anio, ...(respuesta?.data?.anios ?? [])])].sort((a, b) => b - a)).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <Segmented
            className="max-w-full flex-wrap [&_button]:min-h-10"
            ariaLabel="Columnas de la rendición"
            value={vista}
            onChange={setVista}
            options={[
              { value: "eventos", label: "Por evento" },
              { value: "meses", label: "Por mes" },
            ]}
          />
        </div>
        <Button variant="secondary" onClick={exportar} disabled={!data} loading={exportando}>
          Exportar Excel
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {cargando && <p role="status" className="flex items-center gap-2 text-sm text-neutral-500"><LoadingSpinner className="h-4 w-4" /> Cargando rendición…</p>}

      {t && data && (
        <>
          <KpiBand label="Rendición en ARS" className="[&_dd]:[overflow-wrap:anywhere]" items={[
            { label: "Cobrado", value: `$ ${num(t.cobrado)}`, hint: "ARS" },
            { label: "Costo de ventas", value: `$ ${num(t.costoTotal)}`, hint: "ARS" },
            { label: "Resultado", value: `$ ${num(t.resultado)}`, hint: "ARS", tone: t.resultado < 0 ? "negative" : t.resultado > 0 ? "positive" : "neutral" },
            { label: "Margen", value: t.margen === null ? "—" : `${(t.margen * 100).toFixed(1)}%` },
            { label: "Eventos incluidos", value: `${t.eventosIncluidos} / ${data.eventos.length}` },
          ]} />

          {excluidos.length > 0 && (
            <Alert tone="warning" title={`${excluidos.length} ${excluidos.length === 1 ? "evento" : "eventos"} fuera del total`}>
              Movimientos en USD sin tipo de cambio en{" "}
              {excluidos.map((e, i) => (
                <span key={e.id}>
                  {i > 0 && ", "}
                  <Link href={`/eventos/${e.id}?s=pagos`} className="underline underline-offset-2">
                    {e.nombre}
                  </Link>
                </span>
              ))}
              .
            </Alert>
          )}

          <SectionHeading title="Detalle de rendición" />
          {data.eventos.length === 0 ? (
            <div className="table-wrap"><EmptyState compact title={`No hay eventos en ${data.anio}`} /></div>
          ) : (
            <div className="table-wrap is-scroll" role="region" aria-label="Matriz de rendición" tabIndex={0}>
              <table className="table table-compact rendicion">
                <caption className="sr-only">
                  Rendición de eventos {data.anio}, importes en pesos
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="cell-sticky rendicion-label">
                      <span className="text-xs font-medium text-neutral-500">
                        {vista === "meses" ? "Por mes del evento · ARS" : "Importes en ARS"}
                      </span>
                    </th>
                    {columnas.map((c) => (
                      <th key={c.key} scope="col" className="num">
                        {c.titulo}
                      </th>
                    ))}
                    <th scope="col" className="num rendicion-total">Total {data.anio}</th>
                  </tr>
                </thead>
                {data.verPresupuesto && (
                  <Seccion titulo="Ingresos (ventas)" filas={filasIngresos.filter(f => f.tipo !== "total")} columnas={columnas} total={data.total} />
                )}
                <Seccion titulo="Costo de ventas" filas={filasCosto.filter(f => f.tipo !== "total")} columnas={columnas} total={data.total} />
                <tfoot>
                  {[
                    ...filasIngresos.filter(f => f.tipo === "total"),
                    ...filasCosto.filter(f => f.tipo === "total"),
                    ...filasResultado,
                  ].map(fila => <FilaRendicion key={fila.key} fila={fila} columnas={columnas} total={data.total} />)}
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Seccion({
  titulo,
  filas,
  columnas,
  total,
}: {
  titulo: string;
  filas: Fila[];
  columnas: Columna[];
  total: Valores;
}) {
  return (
    <tbody>
      <tr className="table-group">
        <th scope="rowgroup" colSpan={columnas.length + 2}><span>{titulo}</span></th>
      </tr>
      {filas.map(fila => <FilaRendicion key={fila.key} fila={fila} columnas={columnas} total={total} />)}
    </tbody>
  );
}

function FilaRendicion({ fila, columnas, total }: { fila: Fila; columnas: Columna[]; total: Valores }) {
  return (
    <tr>
      <th scope="row" className="cell-sticky rendicion-label"><span className="cell-truncate max-w-32 sm:max-w-none" title={fila.label}>{fila.label}</span></th>
      {columnas.map(c => (
        <td key={c.key} className={c.excluido ? "num is-excluido" : "num"}>
          {celda(fila.valor(c.valores), fila.tipo)}
        </td>
      ))}
      <td className="num rendicion-total">{celda(fila.valor(total), fila.tipo)}</td>
    </tr>
  );
}
