import { Prisma } from "@prisma/client";

type TarifasUtilero = {
  tarifaPorDia: number;
  tarifaArmado?: number | null;
  tarifaDesarmeEvento?: number | null;
  tarifaDesarmeDepo?: number | null;
  tarifaGuardia?: number | null;
};

/** Las tareas con tarifa fija se cotizan por tarea. Día de evento usa la cantidad de días. */
export function montoSugeridoUtilero(utilero: TarifasUtilero, tarea: string, dias: number): string | null {
  if (tarea === "VIATICOS" || tarea === "EXTRA") return null;

  const tarifaPorTarea: Record<string, number | null | undefined> = {
    ARMADO: utilero.tarifaArmado,
    ARMADO_1: utilero.tarifaArmado,
    ARMADO_2: utilero.tarifaArmado,
    ARMADO_3: utilero.tarifaArmado,
    GUARDIA: utilero.tarifaGuardia,
    DESARME_EVENTO: utilero.tarifaDesarmeEvento,
    DESARME_DEPO: utilero.tarifaDesarmeDepo,
  };
  const monto = new Prisma.Decimal(String(tarifaPorTarea[tarea] ?? utilero.tarifaPorDia))
    .mul(tarea === "EVENTO" ? String(dias) : "1");
  return monto.toFixed(2, Prisma.Decimal.ROUND_HALF_UP);
}
