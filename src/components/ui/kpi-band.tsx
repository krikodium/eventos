import type { CSSProperties, ReactNode } from "react";

/**
 * Banda única de métricas: una sola superficie con divisores finos, nunca tarjetas sueltas.
 *
 *   <KpiBand
 *     items={[
 *       { label: "Eventos del mes", value: 12 },
 *       { label: "Cobrado", value: "$ 1.240.000", hint: "ARS" },
 *       { label: "Resultado", value: "$ -80.000", tone: "negative" },
 *     ]}
 *   />
 *
 *   // Una celda más ancha (ej. "Próximo evento"): pasá `template` con las columnas desde `sm`.
 *   <KpiBand template="repeat(4, minmax(0,1fr)) minmax(0,1.6fr)" items={[…, { label: "Próximo", value: <Link …/> }]} />
 *
 * En mobile son 2 columnas (si la cantidad es impar, la última ocupa el ancho); en tablet, las que
 * entren de 10rem; desde `lg`, `columns` o `template`.
 * `tone` solo para estados reales (resultado positivo/negativo), no para decorar.
 * También se puede usar sin componente: `.kpi-band > .kpi > .kpi-label + .kpi-value`.
 */

export type KpiItem = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "neutral" | "positive" | "negative" | "warning";
};

const TONE: Record<NonNullable<KpiItem["tone"]>, string> = {
  neutral: "",
  positive: "text-emerald-700",
  negative: "text-rose-700",
  warning: "text-amber-800",
};

export function KpiBand({
  items,
  columns,
  template,
  label,
  className = "",
}: {
  items: KpiItem[];
  /** Columnas desde `sm`. Por defecto, una por métrica (máx. 6). */
  columns?: number;
  /** grid-template-columns completo desde `sm` (pisa `columns`). */
  template?: string;
  /** Nombre accesible de la banda, ej. "Resumen del mes". */
  label?: string;
  className?: string;
}) {
  const style = {
    "--kpi-cols": String(columns ?? Math.min(items.length, 6)),
    ...(template ? { "--kpi-template": template } : {}),
  } as CSSProperties;

  return (
    <dl aria-label={label} className={`kpi-band ${className}`} style={style}>
      {items.map((item) => (
        <div key={item.label} className="kpi">
          <dt className="kpi-label">{item.label}</dt>
          <dd className={`kpi-value ${TONE[item.tone ?? "neutral"]}`}>{item.value}</dd>
          {item.hint ? <dd className="kpi-hint">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
