import type { Moneda } from "@/lib/montos-input";
import type { TotalesDTO } from "@/lib/presupuestos/totales";

const formato = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function importeConMoneda(valor: string | number, moneda: Moneda) {
  // Intl acepta strings decimales sin convertirlos a Number.
  const formatear = formato.format as (importe: string | number) => string;
  return `${moneda} ${formatear(valor)}`;
}

export function ImportesPorMoneda({ importes, mostrarCeros = false }: {
  importes: TotalesDTO;
  mostrarCeros?: boolean;
}) {
  const monedas = (["ARS", "USD"] as const).filter(moneda => mostrarCeros || importes[moneda] !== "0.00");
  return monedas.length > 0 ? monedas.map(moneda => (
    <span key={moneda} className="block tabular-nums [overflow-wrap:anywhere]">
      {importeConMoneda(importes[moneda], moneda)}
    </span>
  )) : "—";
}
