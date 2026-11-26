/**
 * Utileros dentro de un evento: tareas (DiaUtilero) y pagos (UtileroEnEvento).
 *
 * MONEDA: todo lo de utileros es ARS. Las tarifas del catálogo, el monto de
 * cada tarea y el anticipo / transferencia / efectivo de UtileroEnEvento se
 * cargan y se suman siempre en pesos. Por eso la API fija
 * metodoTransferencia = "TRANSF_ARS" y metodoEfectivo = "EFECTIVO_ARS" en
 * cada escritura (antes quedaban en null) y no acepta USD.
 */

export const TAREAS_UTILERO = new Set([
  "ARMADO",
  "ARMADO_1",
  "ARMADO_2",
  "GUARDIA",
  "EVENTO",
  "DESARME_EVENTO",
  "DESARME_DEPO",
]);

export const METODO_TRANSFERENCIA_UTILERO = "TRANSF_ARS";
export const METODO_EFECTIVO_UTILERO = "EFECTIVO_ARS";

/** Métodos explícitos según qué montos quedan cargados (null si el monto es null). */
export function metodosPagoUtilero(montos: {
  montoTransferencia: number | null;
  montoEfectivo: number | null;
}) {
  return {
    metodoTransferencia: montos.montoTransferencia != null ? METODO_TRANSFERENCIA_UTILERO : null,
    metodoEfectivo: montos.montoEfectivo != null ? METODO_EFECTIVO_UTILERO : null,
  };
}
