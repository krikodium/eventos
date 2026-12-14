"use client";

import { useEffect, useMemo, useState } from "react";
import { RendicionView } from "./rendicion-view";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/estado-badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { KpiBand } from "@/components/ui/kpi-band";
import { fechaArgentina, hoyInput } from "@/lib/fechas";
import { Segmented } from "@/components/ui/segmented";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type ReportMode = "periodo" | "historico";
type HistoricalRange = "12" | "24" | "36" | "todo";
type ExportType = "pdf" | "excel" | null;

type HistoricoMes = {
  periodo: string;
  ingresos: number;
  pagosProveedores: number;
  utileros: number;
  cajaChica: number;
  egresos: number;
  balance: number;
  eventos: number;
  margenPct: number;
};

type ReporteData = {
  modo: ReportMode;
  desde: string;
  hasta: string;
  porRubro: Array<{ rubro: string; total: number; cantidad: number }>;
  porProveedor: Array<{ proveedor: string; total: number; cantidad: number }>;
  porEvento: Array<{
    eventoId: string;
    nombre: string;
    cliente: string;
    fecha: string;
    ingresos: number;
    pagosProveedores: number;
    utileros: number;
    cajaChica: number;
    egresos: number;
    balance: number;
  }>;
  historico: HistoricoMes[];
  eventosSinTipoCambio: Array<{ id: string; nombre: string }>;
  totales: {
    pagosProveedores: number;
    utileros: number;
    cajaChica: number;
    ingresos: number;
    egresos: number;
    balance: number;
  };
};

const COLORS = {
  ingresos: "var(--color-neutral-700)",
  egresos: "var(--color-neutral-300)",
  proveedores: "var(--color-neutral-800)",
  utileros: "var(--color-neutral-500)",
  caja: "var(--color-neutral-300)",
  balance: "var(--color-accent-700)",
};
const GRID = "var(--border-subtle)";
const TICK = { fontSize: 11, fill: "var(--color-neutral-500)" };
const TOOLTIP = { borderColor: "var(--border-subtle)", borderRadius: "var(--radius-control)" };
const PRESETS = [
  { value: "mes", label: "Mes actual" },
  { value: "trimestre", label: "Últimos 3 meses" },
  { value: "anio", label: "Año actual" },
] as const;
const RANGOS = [
  { value: "12", label: "12 meses" },
  { value: "24", label: "24 meses" },
  { value: "36", label: "36 meses" },
  { value: "todo", label: "Todo" },
] as const;

function firstDayMonthsAgo(months: number) {
  const date = new Date(`${hoyInput().slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - months);
  return fechaArgentina(date);
}

function montoReporte(valor: number) {
  return <span className={valor === 0 ? "cell-muted" : valor < 0 ? "cell-neg" : undefined}>
    {valor === 0 ? "—" : formatMoney(valor)}
  </span>;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatCompactMoney(value: number) {
  return new Intl.NumberFormat("es-AR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDate(value: string) {
  return new Date(`${fechaArgentina(new Date(value))}T12:00:00`).toLocaleDateString("es-AR");
}

function formatMonth(periodo: string) {
  const [year, month] = periodo.split("-").map(Number);
  return new Date(year, month - 1, 1)
    .toLocaleDateString("es-AR", { month: "short", year: "2-digit" })
    .replace(" de ", " ");
}

function RankingList({
  title,
  description,
  items,
  emptyLabel,
}: {
  title: string;
  description: string;
  items: Array<{ name: string; total: number; count: number }>;
  emptyLabel: string;
}) {
  return (
    <section className="min-w-0 space-y-3">
      <SectionHeading title={title} description={description} />
      <div className="surface max-h-96 overflow-y-auto px-4">
        {items.length ? (
          <ul className="divide-y divide-border-subtle">
            {items.map((item) => (
              <li key={item.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <div className="min-w-0">
                  <p className="wrap-anywhere font-medium">{item.name}</p>
                  <p className="text-xs text-neutral-500">{item.count} {item.count === 1 ? "movimiento" : "movimientos"}</p>
                </div>
                <span className="font-semibold tabular-nums">{formatMoney(item.total)}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState compact title={emptyLabel} />}
      </div>
    </section>
  );
}

type Vista = "rendicion" | "analisis";

export function ReportesView() {
  const [vista, setVista] = useState<Vista>("rendicion");
  return (
    <div className="space-y-6">
      <Segmented
        ariaLabel="Tipo de informe"
        className="max-w-full flex-wrap [&_button]:min-h-10"
        value={vista}
        onChange={setVista}
        options={[
          { value: "rendicion", label: "Rendición de eventos" },
          { value: "analisis", label: "Análisis por período" },
        ]}
      />
      {vista === "rendicion" ? <RendicionView /> : <AnalisisFinanciero />}
    </div>
  );
}

function AnalisisFinanciero() {
  const [mode, setMode] = useState<ReportMode>("periodo");
  const [historicalRange, setHistoricalRange] = useState<HistoricalRange>("12");
  const [activePreset, setActivePreset] = useState("mes");
  const [desde, setDesde] = useState(() => firstDayMonthsAgo(0));
  const [hasta, setHasta] = useState(hoyInput);
  const [respuesta, setRespuesta] = useState<{ consulta: string; data?: ReporteData; error?: string } | null>(null);
  const [exporting, setExporting] = useState<ExportType>(null);
  const [errorExportacion, setErrorExportacion] = useState("");
  const params = new URLSearchParams({ modo: mode, hasta });
  if (mode === "historico") params.set("alcance", historicalRange);
  if (mode !== "historico" || historicalRange !== "todo") params.set("desde", desde);
  const consulta = params.toString();
  const fechasInvalidas = mode === "periodo" && (!desde || !hasta || desde > hasta);
  const actual = !fechasInvalidas && respuesta?.consulta === consulta ? respuesta : null;
  const data = actual?.data;
  const loading = !fechasInvalidas && !actual;
  const error = fechasInvalidas ? "Elegí una fecha desde y hasta, en ese orden." : actual?.error || errorExportacion;

  const egresosData = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Proveedores", value: data.totales.pagosProveedores, color: COLORS.proveedores },
      { name: "Utileros", value: data.totales.utileros, color: COLORS.utileros },
      { name: "Caja chica", value: data.totales.cajaChica, color: COLORS.caja },
    ].filter((item) => item.value > 0);
  }, [data]);

  const historicalChartData = useMemo(
    () => data?.historico.map((item) => ({ ...item, label: formatMonth(item.periodo) })) ?? [],
    [data]
  );
  const historicalChartWidth = Math.max(440, historicalChartData.length * 56);
  const cantidadEventos = data?.porEvento.length ?? 0;
  const margen = data && data.totales.ingresos > 0 ? (data.totales.balance / data.totales.ingresos) * 100 : 0;
  const rentables = data?.porEvento.filter((evento) => evento.balance >= 0).length ?? 0;
  const mejorMes = historicalChartData.reduce<HistoricoMes & { label: string } | null>(
    (best, current) => !best || current.balance > best.balance ? current : best,
    null
  );
  const peorMes = historicalChartData.reduce<HistoricoMes & { label: string } | null>(
    (worst, current) => !worst || current.balance < worst.balance ? current : worst,
    null
  );

  function selectMode(nextMode: ReportMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorExportacion("");
    if (nextMode === "historico") {
      setHistoricalRange("12");
      setDesde(firstDayMonthsAgo(11));
      setHasta(hoyInput());
    } else {
      setActivePreset("mes");
      setDesde(firstDayMonthsAgo(0));
      setHasta(hoyInput());
    }
  }

  function applyPeriodPreset(preset: "mes" | "trimestre" | "anio") {
    setActivePreset(preset);
    setHasta(hoyInput());
    if (preset === "mes") setDesde(firstDayMonthsAgo(0));
    if (preset === "trimestre") setDesde(firstDayMonthsAgo(2));
    if (preset === "anio") setDesde(`${hoyInput().slice(0, 4)}-01-01`);
  }

  function applyHistoricalRange(range: HistoricalRange) {
    setHistoricalRange(range);
    setHasta(hoyInput());
    if (range !== "todo") setDesde(firstDayMonthsAgo(Number(range) - 1));
  }

  useEffect(() => {
    if (fechasInvalidas) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/reportes?${consulta}`, { signal: controller.signal });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error ?? "No se pudo generar el reporte.");
        if (!controller.signal.aborted) setRespuesta({ consulta, data: payload });
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setRespuesta({ consulta, error: requestError instanceof Error ? requestError.message : "No se pudo generar el reporte." });
        }
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [consulta, fechasInvalidas]);

  async function exportarExcel() {
    if (!data) return;
    setErrorExportacion("");
    setExporting("excel");
    try {
      const XLSX = (await import("xlsx")).default;
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
        { Concepto: "Ingresos", Monto: data.totales.ingresos },
        { Concepto: "Pagos a proveedores", Monto: data.totales.pagosProveedores },
        { Concepto: "Utileros", Monto: data.totales.utileros },
        { Concepto: "Caja chica", Monto: data.totales.cajaChica },
        { Concepto: "Egresos", Monto: data.totales.egresos },
        { Concepto: "Balance", Monto: data.totales.balance },
        { Concepto: "Margen", Monto: margen / 100 },
      ]), "Resumen");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data.porEvento.map((evento) => ({
        Evento: evento.nombre,
        Cliente: evento.cliente,
        Fecha: formatDate(evento.fecha),
        Ingresos: evento.ingresos,
        Proveedores: evento.pagosProveedores,
        Utileros: evento.utileros,
        "Caja chica": evento.cajaChica,
        Egresos: evento.egresos,
        Balance: evento.balance,
      }))), "Eventos");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data.historico.map((mes) => ({
        Mes: mes.periodo,
        Ingresos: mes.ingresos,
        Egresos: mes.egresos,
        Balance: mes.balance,
        Margen: mes.margenPct / 100,
        Eventos: mes.eventos,
      }))), "Histórico mensual");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data.porRubro), "Rubros");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data.porProveedor), "Proveedores");
      XLSX.writeFile(workbook, `reporte-${data.desde}-${data.hasta}.xlsx`);
    } catch {
      setErrorExportacion("No se pudo exportar el archivo Excel.");
    } finally {
      setExporting(null);
    }
  }

  async function exportarPDF() {
    if (!data) return;
    setErrorExportacion("");
    setExporting("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const marginX = 14;
      const right = 196;
      let y = 18;
      const addHeader = () => {
        doc.setFillColor(11, 13, 16);
        doc.rect(0, 0, 210, 28, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.text(data.modo === "historico" ? "Reporte financiero histórico" : "Reporte financiero", marginX, 12);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(190, 200, 214);
        doc.text(`${formatDate(data.desde)} — ${formatDate(data.hasta)}`, marginX, 19);
        y = 38;
      };
      const ensureSpace = (height: number) => {
        if (y + height < 280) return;
        doc.addPage();
        addHeader();
      };
      addHeader();
      const summary = [
        ["Ingresos", formatMoney(data.totales.ingresos)],
        ["Egresos", formatMoney(data.totales.egresos)],
        ["Balance", formatMoney(data.totales.balance)],
        ["Margen", `${margen.toFixed(1)}%`],
      ];
      summary.forEach(([label, value], index) => {
        const x = marginX + (index % 2) * 92;
        const top = y + Math.floor(index / 2) * 20;
        doc.setFillColor(247, 248, 250);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(x, top, 86, 15, 2, 2, "FD");
        doc.setTextColor(100, 116, 139);
        doc.setFontSize(8);
        doc.text(label, x + 4, top + 5);
        doc.setTextColor(15, 23, 42);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text(value, x + 4, top + 11.5);
      });
      y += 47;
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Desglose por evento", marginX, y);
      y += 7;
      for (const evento of data.porEvento) {
        ensureSpace(10);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text(`${evento.nombre.slice(0, 30)} · ${evento.cliente.slice(0, 24)}`, marginX, y);
        doc.text(formatMoney(evento.balance), right, y, { align: "right" });
        doc.setDrawColor(235, 238, 242);
        doc.line(marginX, y + 3, right, y + 3);
        y += 8;
      }
      if (data.historico.length) {
        ensureSpace(18);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text("Evolución mensual", marginX, y);
        y += 7;
        for (const mes of data.historico) {
          ensureSpace(9);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text(formatMonth(mes.periodo), marginX, y);
          doc.text(`Ingresos ${formatMoney(mes.ingresos)}`, 74, y);
          doc.text(`Balance ${formatMoney(mes.balance)}`, right, y, { align: "right" });
          y += 7;
        }
      }
      doc.save(`reporte-${data.desde}-${data.hasta}.pdf`);
    } catch {
      setErrorExportacion("No se pudo exportar el PDF.");
    } finally {
      setExporting(null);
    }
  }

  function exportarCSV() {
    if (!data) return;
    const csvCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const lines = [
      ["Mes", "Ingresos", "Egresos", "Balance", "Margen", "Eventos"].map(csvCell).join(","),
      ...data.historico.map((mes) => [mes.periodo, mes.ingresos, mes.egresos, mes.balance, mes.margenPct, mes.eventos].map(csvCell).join(",")),
      "",
      ["Evento", "Cliente", "Fecha", "Ingresos", "Egresos", "Balance"].map(csvCell).join(","),
      ...data.porEvento.map((evento) => [evento.nombre, evento.cliente, evento.fecha, evento.ingresos, evento.egresos, evento.balance].map(csvCell).join(",")),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `reporte-${data.desde}-${data.hasta}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="space-y-3">
        <SectionHeading
          title="Período de análisis"
          actions={
            <Segmented
              ariaLabel="Modo de análisis"
              value={mode}
              onChange={selectMode}
              className="[&_button]:min-h-10"
              options={[
                { value: "periodo", label: "Por período" },
                { value: "historico", label: "Histórico" },
              ]}
            />
          }
        />
        <div className="surface flex flex-wrap items-end gap-4 p-4 sm:p-5">
          {mode === "periodo" ? (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Períodos predefinidos">
                {PRESETS.map(({ value, label }) => (
                  <Button key={value} size="sm" className="min-h-10" variant={activePreset === value ? "primary" : "secondary"}
                    aria-pressed={activePreset === value} onClick={() => applyPeriodPreset(value)}>
                    {label}
                  </Button>
                ))}
              </div>
              <div className="grid w-full min-w-0 grid-cols-2 gap-3 sm:w-auto">
                <Field label="Desde">
                  <input type="date" value={desde} max={hasta} onChange={(e) => { setDesde(e.target.value); setActivePreset("personalizado"); }} className="min-w-0" />
                </Field>
                <Field label="Hasta">
                  <input type="date" value={hasta} min={desde} onChange={(e) => { setHasta(e.target.value); setActivePreset("personalizado"); }} className="min-w-0" />
                </Field>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Alcance histórico">
              {RANGOS.map(({ value, label }) => (
                <Button key={value} size="sm" className="min-h-10" variant={historicalRange === value ? "primary" : "secondary"}
                  aria-pressed={historicalRange === value} onClick={() => applyHistoricalRange(value)}>
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>
      </section>

      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <p role="status" className="flex items-center gap-2 text-sm text-neutral-500"><LoadingSpinner className="h-4 w-4" /> Cargando reporte…</p>}

      {data && (
        <>
          <section className="space-y-3">
            <SectionHeading
              title={data.modo === "historico" ? "Reporte histórico" : "Reporte por período"}
              description={`${formatDate(data.desde)} al ${formatDate(data.hasta)} · Importes en ARS`}
              actions={
                <div className="flex flex-wrap gap-2">
                  <Button onClick={exportarPDF} loading={exporting === "pdf"} disabled={exporting !== null}>Exportar PDF</Button>
                  <Button variant="secondary" onClick={exportarExcel} loading={exporting === "excel"} disabled={exporting !== null}>Excel</Button>
                  <Button variant="ghost" onClick={exportarCSV}>CSV</Button>
                </div>
              }
            />
            {data.eventosSinTipoCambio.length > 0 && (
              <Alert tone="warning" title={`${data.eventosSinTipoCambio.length} eventos fuera del reporte`}>
                Tienen movimientos en USD sin tipo de cambio. {data.eventosSinTipoCambio.map((evento) => evento.nombre).join(", ")}.
              </Alert>
            )}
            <KpiBand label="Resultado en ARS" className="[&_dd]:[overflow-wrap:anywhere]" items={[
              { label: "Ingresos", value: formatMoney(data.totales.ingresos) },
              { label: "Egresos", value: formatMoney(data.totales.egresos) },
              {
                label: "Resultado neto",
                value: formatMoney(data.totales.balance),
                hint: `${margen.toFixed(1)}% de margen`,
                tone: data.totales.balance < 0 ? "negative" : data.totales.balance > 0 ? "positive" : "neutral",
              },
              { label: "Eventos con movimientos", value: cantidadEventos },
              { label: "Eventos rentables", value: `${rentables}/${cantidadEventos}` },
            ]} />
          </section>

          <section className="min-w-0 space-y-3">
            <SectionHeading title="Evolución mensual" description="Ingresos, egresos y resultado en ARS." />
            {mejorMes && peorMes ? (
              <>
                <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-neutral-500">
                  <span>Mejor mes <strong className="font-semibold text-neutral-800">{mejorMes.label} · {formatMoney(mejorMes.balance)}</strong></span>
                  <span>Menor resultado <strong className="font-semibold text-neutral-800">{peorMes.label} · {formatMoney(peorMes.balance)}</strong></span>
                </p>
                <div className="surface max-w-full overflow-x-auto p-4">
                  <div className="h-72" style={{ minWidth: historicalChartWidth }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={historicalChartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                        <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={(value) => `$${formatCompactMoney(Number(value))}`} tick={TICK} axisLine={false} tickLine={false} width={70} />
                        <Tooltip formatter={(value) => formatMoney(Number(value ?? 0))} contentStyle={TOOLTIP} />
                        <Bar dataKey="ingresos" name="Ingresos" fill={COLORS.ingresos} maxBarSize={24} />
                        <Bar dataKey="egresos" name="Egresos" fill={COLORS.egresos} maxBarSize={24} />
                        <Line dataKey="balance" name="Resultado" stroke={COLORS.balance} strokeWidth={2} dot={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            ) : <div className="surface"><EmptyState compact title="Sin movimientos para graficar" /></div>}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="min-w-0 space-y-3">
              <SectionHeading title="Composición de egresos" />
              <KpiBand label="Egresos en ARS por concepto" className="[&_dd]:[overflow-wrap:anywhere]" items={[
                { label: "Proveedores", value: formatMoney(data.totales.pagosProveedores) },
                { label: "Utileros", value: formatMoney(data.totales.utileros) },
                { label: "Caja chica", value: formatMoney(data.totales.cajaChica) },
              ]} />
              {egresosData.length > 0 && (
                <div className="surface h-56 min-w-0 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={egresosData} dataKey="value" nameKey="name" innerRadius="45%" outerRadius="84%" stroke="var(--surface)">
                        {egresosData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value) => formatMoney(Number(value ?? 0))} contentStyle={TOOLTIP} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
            <section className="min-w-0 space-y-3">
              <SectionHeading title="Eventos con mayores egresos" description="Hasta ocho eventos del período." />
              {cantidadEventos ? (
                <div className="surface h-80 min-w-0 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.porEvento.slice(0, 8)} layout="vertical" margin={{ right: 12 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID} />
                      <XAxis type="number" tickFormatter={(value) => `$${formatCompactMoney(Number(value))}`} tick={TICK} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="nombre" width={90} tick={TICK} axisLine={false} tickLine={false} tickFormatter={(value: string) => value.length > 13 ? `${value.slice(0, 13)}…` : value} />
                      <Tooltip formatter={(value) => formatMoney(Number(value ?? 0))} contentStyle={TOOLTIP} />
                      <Bar dataKey="egresos" name="Egresos" fill={COLORS.egresos} maxBarSize={24} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="surface"><EmptyState compact title="Sin movimientos por evento" /></div>}
            </section>
          </div>

          <section className="min-w-0 space-y-3">
            <SectionHeading title="Resultado por evento" description="Detalle de ingresos, costos y resultado en ARS." />
            <div className="table-wrap is-scroll" role="region" aria-label="Resultado por evento" tabIndex={0}>
              {cantidadEventos ? (
                <table className="table table-stack">
                  <thead><tr><th>Evento / cliente</th><th>Fecha</th>{["Ingresos", "Proveedores", "Utileros", "Caja chica", "Balance"].map((label) => <th key={label} className="num">{label}</th>)}</tr></thead>
                  <tbody>
                    {data.porEvento.map((evento) => {
                      const margenEvento = evento.ingresos > 0 ? (evento.balance / evento.ingresos) * 100 : 0;
                      return (
                        <tr key={evento.eventoId}>
                          <td data-primary>
                            <span className="cell-main cell-truncate" title={evento.nombre}>{evento.nombre}</span>
                            <span className="cell-sub cell-truncate" title={evento.cliente || undefined}>{evento.cliente || "—"}</span>
                          </td>
                          <td data-label="Fecha" className="tabular-nums whitespace-nowrap">{formatDate(evento.fecha)}</td>
                          <td data-label="Ingresos" className="num">{montoReporte(evento.ingresos)}</td>
                          <td data-label="Proveedores" className="num">{montoReporte(evento.pagosProveedores)}</td>
                          <td data-label="Utileros" className="num">{montoReporte(evento.utileros)}</td>
                          <td data-label="Caja chica" className="num">{montoReporte(evento.cajaChica)}</td>
                          <td data-label="Balance" className="num">
                            <div>
                              <p className="font-semibold">{montoReporte(evento.balance)}</p>
                              <Badge tono={evento.balance < 0 ? "danger" : evento.balance > 0 ? "success" : "neutral"}>{margenEvento.toFixed(1)}%</Badge>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot><tr>
                    <th scope="row" colSpan={2}>Total ARS</th>
                    <td data-label="Ingresos" className="num">{montoReporte(data.totales.ingresos)}</td>
                    <td data-label="Proveedores" className="num">{montoReporte(data.totales.pagosProveedores)}</td>
                    <td data-label="Utileros" className="num">{montoReporte(data.totales.utileros)}</td>
                    <td data-label="Caja chica" className="num">{montoReporte(data.totales.cajaChica)}</td>
                    <td data-label="Balance" className="num">{montoReporte(data.totales.balance)}</td>
                  </tr></tfoot>
                </table>
              ) : <EmptyState compact title="Sin movimientos en el período" />}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <RankingList title="Pagos por rubro" description="Importes imputados en ARS." emptyLabel="Sin pagos por rubro"
              items={data.porRubro.map((item) => ({ name: item.rubro, total: item.total, count: item.cantidad }))} />
            <RankingList title="Pagos por proveedor" description="Importes imputados en ARS." emptyLabel="Sin pagos por proveedor"
              items={data.porProveedor.map((item) => ({ name: item.proveedor, total: item.total, count: item.cantidad }))} />
          </div>
        </>
      )}
    </div>
  );
}
