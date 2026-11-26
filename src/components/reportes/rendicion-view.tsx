"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Segmented } from "@/components/ui/segmented";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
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

type Respuesta = Rendicion & { anio: number; anios: number[]; detalle: Detalle };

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

const num = (v: number) => v.toLocaleString("es-AR", { maximumFractionDigits: 0 });

function celda(v: number | null, tipo?: Fila["tipo"]) {
  if (v === null) return <span className="text-neutral-300">—</span>;
  if (tipo === "pct") return `${(v * 100).toFixed(1)}%`;
  if (v === 0) return <span className="text-neutral-300">·</span>;
  return num(v);
}

const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });

export function RendicionView() {
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [data, setData] = useState<Respuesta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [exportando, setExportando] = useState(false);
  const [vista, setVista] = useState<Vista>("eventos");

  // Se recalcula sola al cambiar el año: no hay botón "Generar".
  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setError("");
    fetch(`/api/reportes/rendicion?anio=${anio}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error ?? "No se pudo cargar la rendición");
        if (!cancelado) setData(body);
      })
      .catch((e) => !cancelado && setError(e instanceof Error ? e.message : "Error"))
      .finally(() => !cancelado && setCargando(false));
    return () => {
      cancelado = true;
    };
  }, [anio]);

  const filasIngresos: Fila[] = [
    { key: "presupuesto", label: "Presupuestado", valor: (e) => e.presupuesto },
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
    { key: "resp", label: "Resultado presupuestado", valor: (e) => e.resultadoPresupuestado, tipo: "resultado" },
    { key: "margen", label: "Margen sobre cobrado", valor: (e) => e.margen, tipo: "pct" },
  ];

  const columnasEventos = (d: Respuesta): Columna[] =>
    d.eventos.map((e) => ({
      key: e.id,
      tituloTexto: `${e.nombre} ${fechaCorta(e.fecha)}`,
      titulo: (
        <Link href={`/eventos/${e.id}`} className="rendicion-evento" title={`${e.cliente} · ${estadoEvento(e.estado).label}`}>
          <span className="block truncate">{e.nombre}</span>
          <span className="block text-[11px] font-normal text-neutral-400">
            {fechaCorta(e.fecha)}
            {e.movimientosUsdSinTc > 0 && <span className="ml-1 text-amber-600">· falta TC</span>}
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
          <span className="block text-[11px] font-normal text-neutral-400">
            {m.eventosIncluidos + m.eventosExcluidos === 0
              ? "sin eventos"
              : `${m.eventosIncluidos} evento${m.eventosIncluidos === 1 ? "" : "s"}`}
            {m.eventosExcluidos > 0 && <span className="ml-1 text-amber-600">· {m.eventosExcluidos} sin TC</span>}
          </span>
        </span>
      ),
      valores: m,
      excluido: false,
    }));

  async function exportar() {
    if (!data) return;
    setExportando(true);
    try {
      const XLSX = (await import("xlsx")).default;
      const wb = XLSX.utils.book_new();
      const nombreEvento = new Map(data.eventos.map((e) => [e.id, e.nombre]));
      const tcEvento = new Map(data.eventos.map((e) => [e.id, e.tipoCambioUsd]));
      // TC efectivo: el del movimiento o el de respaldo del evento. null = sin convertir.
      const tcDe = (m: { eventoId: string; metodoPago: string; tipoCambio?: number | null }) =>
        monedaDeMetodo(m.metodoPago) === "USD" ? (m.tipoCambio ?? tcEvento.get(m.eventoId) ?? null) : null;
      const enPesos = (m: { eventoId: string; metodoPago: string; monto: number; tipoCambio?: number | null }) => {
        if (monedaDeMetodo(m.metodoPago) === "ARS") return m.monto;
        const tc = tcDe(m);
        return tc ? m.monto * tc : null;
      };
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
      setError("No se pudo exportar el Excel.");
    } finally {
      setExportando(false);
    }
  }

  const excluidos = data?.eventos.filter((e) => e.movimientosUsdSinTc > 0) ?? [];
  const columnas = data ? (vista === "meses" ? columnasMeses(data) : columnasEventos(data)) : [];
  const t = data?.total;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="rend-anio" className="text-[13px] font-medium text-neutral-600">
            Año
          </label>
          <select
            id="rend-anio"
            value={anio}
            onChange={(e) => setAnio(Number(e.target.value))}
            className="w-28"
          >
            {(data?.anios ?? [anio]).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <Segmented
            size="sm"
            ariaLabel="Columnas de la rendición"
            value={vista}
            onChange={setVista}
            options={[
              { value: "eventos", label: "Por evento" },
              { value: "meses", label: "Por mes" },
            ]}
          />
          {cargando && <LoadingSpinner className="h-4 w-4 text-neutral-400" />}
        </div>
        <button type="button" onClick={exportar} disabled={!data || exportando} className="btn btn-secondary btn-sm">
          {exportando ? <LoadingSpinner className="h-3.5 w-3.5" /> : null}
          Exportar Excel
        </button>
      </div>

      {error && <p role="alert" className="form-error">{error}</p>}

      {t && data && (
        <>
          <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-neutral-200 bg-white lg:grid-cols-5 lg:divide-x lg:divide-neutral-200">
            {[
              ["Cobrado", `$ ${num(t.cobrado)}`, "text-neutral-950"],
              ["Costo de ventas", `$ ${num(t.costoTotal)}`, "text-neutral-950"],
              ["Resultado", `$ ${num(t.resultado)}`, t.resultado >= 0 ? "text-emerald-700" : "text-rose-700"],
              ["Margen", t.margen === null ? "—" : `${(t.margen * 100).toFixed(1)}%`, "text-neutral-950"],
              ["Eventos", `${t.eventosIncluidos} / ${data.eventos.length}`, "text-neutral-950"],
            ].map(([label, value, color]) => (
              <div key={label} className="min-w-0 border-b border-neutral-100 px-4 py-4 last:col-span-2 lg:border-b-0 lg:last:col-span-1">
                <dt className="text-[12px] font-medium text-neutral-500">{label}</dt>
                <dd className={`mt-1 whitespace-nowrap text-lg font-semibold tabular-nums xl:text-xl ${color}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {excluidos.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
              <strong className="font-semibold">
                {excluidos.length} evento{excluidos.length === 1 ? "" : "s"} fuera del total
              </strong>{" "}
              porque tienen pagos o cobros en USD sin tipo de cambio (cargalo en el movimiento):{" "}
              {excluidos.map((e, i) => (
                <span key={e.id}>
                  {i > 0 && ", "}
                  <Link href={`/eventos/${e.id}?s=pagos`} className="underline underline-offset-2">
                    {e.nombre}
                  </Link>
                </span>
              ))}
              .
            </p>
          )}

          {data.eventos.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center text-sm text-neutral-500">
              No hay eventos con fecha en {data.anio}.
            </p>
          ) : (
            <div className="rendicion-wrap">
              <table className="rendicion">
                <caption className="sr-only">
                  Rendición de eventos {data.anio}, importes en pesos
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="rendicion-label">
                      <span className="text-[11px] font-medium text-neutral-400">
                        {vista === "meses" ? "Por mes del evento · ARS" : "Importes en ARS"}
                      </span>
                    </th>
                    {columnas.map((c) => (
                      <th key={c.key} scope="col">
                        {c.titulo}
                      </th>
                    ))}
                    <th scope="col" className="rendicion-total">Total {data.anio}</th>
                  </tr>
                </thead>
                <Seccion titulo="Ingresos (ventas)" filas={filasIngresos} columnas={columnas} total={data.total} />
                <Seccion titulo="Costo de ventas" filas={filasCosto} columnas={columnas} total={data.total} />
                <Seccion titulo="Resultado" filas={filasResultado} columnas={columnas} total={data.total} />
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
      <tr className="rendicion-seccion">
        <th scope="rowgroup" colSpan={columnas.length + 2}>
          <span>{titulo}</span>
        </th>
      </tr>
      {filas.map((f) => {
        const vTotal = f.valor(total);
        return (
          <tr key={f.key} className={f.tipo ? `is-${f.tipo}` : undefined}>
            <th scope="row" className="rendicion-label">
              {f.label}
            </th>
            {columnas.map((c) => {
              const v = f.valor(c.valores);
              const negativo = f.tipo === "resultado" && v !== null && v < 0;
              return (
                <td key={c.key} className={`${negativo ? "text-rose-700" : ""} ${c.excluido ? "is-excluido" : ""}`}>
                  {celda(v, f.tipo)}
                </td>
              );
            })}
            <td className={`rendicion-total ${f.tipo === "resultado" && (vTotal ?? 0) < 0 ? "text-rose-700" : ""}`}>
              {celda(vTotal, f.tipo)}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}
