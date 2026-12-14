"use client";

import { useState } from "react";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { CERO, decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Movimiento = { proveedor: string; rubro: string; monto: number };

type Props = {
  movimientosSinTc?: number;
  sinJornales?: boolean;
  pagos: Array<{ monto: number; proveedor: { nombre: string }; rubro: { nombre: string } }>;
  diasUtileros: Array<{ monto: number; tipo?: string; utilero: { nombre: string } }>;
  cajaChica: Array<{ monto: number; sentido?: string | null; empleadaEncargada: string; concepto: string | null }>;
};

const TIPOS_DIA: Record<string, string> = {
  ARMADO: "Armado",
  ARMADO_1: "Armado 1",
  ARMADO_2: "Armado 2",
  ARMADO_3: "Armado 3",
  GUARDIA: "Guardia",
  EVENTO: "Día evento",
  DESARME_EVENTO: "Desarme evento",
  DESARME_DEPO: "Desarme depósito",
  VIATICOS: "Viáticos",
  EXTRA: "Extra",
};

const COLORES = ["#625ce4", "#737384", "#9c9ca9", "#c2c2cc", "#555565", "#d9d9e0"];
const color = (i: number) => COLORES[i % COLORES.length];

function agrupar(movimientos: Movimiento[], campo: "rubro" | "proveedor") {
  const totales = new Map<string, ReturnType<typeof decimalEvento>>();
  for (const m of movimientos) totales.set(m[campo], (totales.get(m[campo]) ?? CERO).add(decimalEvento(m.monto)));
  return [...totales].sort((a, b) => b[1].cmp(a[1])).map(([name, monto]) => ({
    name, monto, value: monto.toNumber(),
  }));
}

type Grupo = ReturnType<typeof agrupar>[number];

function montoGasto(monto: Grupo["monto"]) {
  return <span className={monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
    {monto.isZero() ? "—" : importeEvento(monto, "ARS")}
  </span>;
}

function GraficoRubros({ data }: { data: Grupo[] }) {
  return (
    <div className="h-56 min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" outerRadius="87%" innerRadius="58%" paddingAngle={2}>
            {data.map((item, i) => <Cell key={item.name} fill={color(i)} />)}
          </Pie>
          <Tooltip formatter={valor => importeEvento(decimalEvento(String(valor)), "ARS")} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function ListaGastos({ grupos, colorear = false }: { grupos: Grupo[]; colorear?: boolean }) {
  return (
    <ul className="max-h-64 divide-y divide-neutral-100 overflow-y-auto">
      {grupos.map(({ name, monto }, i) => (
        <li key={name} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm">
          <span className="min-w-0 break-words">
            {colorear && <span aria-hidden="true" className="mr-2 inline-block size-2.5" style={{ backgroundColor: color(i) }} />}
            {name}
          </span>
          <span className="font-medium tabular-nums">{importeEvento(monto, "ARS")}</span>
        </li>
      ))}
    </ul>
  );
}

export function ResumenGastosEvento({ pagos, diasUtileros, cajaChica, movimientosSinTc = 0, sinJornales }: Props) {
  const [abierto, setAbierto] = useState(false);
  const movimientos = [
    ...pagos.map(p => ({ proveedor: p.proveedor.nombre, rubro: p.rubro.nombre, monto: p.monto })),
    ...diasUtileros.map(d => ({ proveedor: d.utilero.nombre, rubro: TIPOS_DIA[d.tipo ?? "EVENTO"] ?? d.tipo ?? "Utileros", monto: d.monto })),
    ...cajaChica.filter(c => cajaSentidoEsEgreso(c.sentido)).map(c => ({
      proveedor: c.empleadaEncargada, rubro: c.concepto ?? "Caja chica", monto: c.monto,
    })),
  ].sort((a, b) => b.monto - a.monto);
  const total = movimientos.reduce((suma, fila) => suma.add(decimalEvento(fila.monto)), CERO);
  const rubros = agrupar(movimientos, "rubro");
  const proveedores = agrupar(movimientos, "proveedor");
  const porRubro = new Map<string, Movimiento[]>();
  for (const movimiento of movimientos) {
    const grupo = porRubro.get(movimiento.rubro) ?? [];
    grupo.push(movimiento);
    porRubro.set(movimiento.rubro, grupo);
  }

  return (
    <div className="min-w-0 space-y-4">
      {(sinJornales || movimientosSinTc > 0) && <div className="space-y-2">
        {sinJornales && <Alert tone="info">El análisis excluye los jornales de utileros.</Alert>}
        {movimientosSinTc > 0 && <Alert tone="warning">
          {movimientosSinTc} {movimientosSinTc === 1 ? "movimiento quedó fuera del gráfico" : "movimientos quedaron fuera del gráfico"} por falta de tipo de cambio o moneda válida.
        </Alert>}
      </div>}
      {movimientos.length > 0 && (
        <div className="surface divide-y divide-neutral-200">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
            <div>
              <p className="text-sm text-neutral-500">Total de egresos en ARS</p>
              <p className="text-xl font-semibold tabular-nums">{importeEvento(total, "ARS")}</p>
            </div>
            <IconButton size="md" label="Ampliar gráficos de gastos" onClick={() => setAbierto(true)}>
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M5 9V5h4m10 4V5h-4M5 15v4h4m10-4v4h-4" />
              </svg>
            </IconButton>
          </div>
          <div className="grid min-w-0 gap-6 p-4 sm:p-5 lg:grid-cols-3">
            <GraficoRubros data={rubros} />
            <div className="min-w-0">
              <h3 className="mb-2 text-sm font-semibold">Por rubro</h3>
              <ListaGastos grupos={rubros} colorear />
            </div>
            <div className="min-w-0">
              <h3 className="mb-2 text-sm font-semibold">Por proveedor</h3>
              <ListaGastos grupos={proveedores} />
            </div>
          </div>
        </div>
      )}
      <section className="min-w-0 space-y-3">
        <SectionHeading title="Detalle de gastos" />
        {movimientos.length === 0 ? (
          <div className="table-wrap"><EmptyState compact title="Sin gastos para mostrar" /></div>
        ) : (
          <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Detalle de gastos">
            <table className="table table-stack">
              <thead><tr><th scope="col">Proveedor</th><th scope="col" className="num">Monto ARS</th></tr></thead>
              {rubros.map(({ name, monto }) => (
                <tbody key={name}>
                  <tr className="table-group">
                    <th scope="rowgroup"><span className={name ? "cell-truncate" : "cell-muted"} title={name || undefined}>{name || "—"}</span></th>
                    <td className="num" data-label="Subtotal ARS">{montoGasto(monto)}</td>
                  </tr>
                  {porRubro.get(name)?.map((m, i) => (
                    <tr key={i}>
                      <td data-primary><span className="cell-main cell-truncate" title={m.proveedor}>{m.proveedor}</span></td>
                      <td data-label="Monto ARS" className="num">{montoGasto(decimalEvento(m.monto))}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot><tr><th scope="row">Total ARS</th><td className="num">{montoGasto(total)}</td></tr></tfoot>
            </table>
          </div>
        )}
      </section>
      {movimientos.length > 0 && (
        <Dialog open={abierto} onClose={() => setAbierto(false)} size="lg" title="Gráficos de gastos en ARS">
          {abierto && <div className="space-y-6">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2 sm:items-center">
              <GraficoRubros data={rubros} />
              <ListaGastos grupos={rubros} colorear />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Por proveedor</h3>
              <div className="h-80 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={proveedores} layout="vertical" margin={{ right: 16 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={valor => importeEvento(decimalEvento(String(valor)), "ARS")} />
                    <Bar dataKey="value" fill={COLORES[0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>}
        </Dialog>
      )}
    </div>
  );
}
