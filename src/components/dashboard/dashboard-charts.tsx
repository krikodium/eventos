"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { importeConMoneda } from "./importes-por-moneda";

type Props = {
  ingresos: number;
  pagos: number;
  utileros: number;
  cajaChica: number;
};

const eje = new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 });

export function DashboardCharts({ ingresos, pagos, utileros, cajaChica }: Props) {
  const data = [
    { name: "Ingresos", value: ingresos },
    { name: "Proveedores", value: pagos },
    { name: "Utileros", value: utileros },
    { name: "Caja chica", value: cajaChica },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return (
      <EmptyState compact title="Sin movimientos para mostrar"
        actions={<Button href="/eventos" variant="secondary">Ver eventos</Button>} />
    );
  }

  return (
    <div className="h-52 min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={(v) => eje.format(v)}
            tick={{ fontSize: 12, fill: "var(--color-neutral-600)" }}
            tickCount={4}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={80}
            tick={{ fontSize: 12, fill: "var(--color-neutral-700)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value: number | undefined) => [importeConMoneda(value ?? 0, "ARS"), ""]}
            contentStyle={{
              fontSize: 12,
              background: "var(--surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-control)",
            }}
            cursor={{ fill: "var(--surface-muted)" }}
          />
          <Bar dataKey="value" fill="var(--color-neutral-600)" radius={[0, 3, 3, 0]} barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
