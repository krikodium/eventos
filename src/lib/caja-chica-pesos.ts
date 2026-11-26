/**
 * Sentido de los movimientos de caja chica.
 *
 * La conversión a pesos de la caja se hace con la regla general de
 * cartera-eventos (sumarMovimientosEnArs) y los saldos por moneda con
 * saldos-caja; acá solo queda la convención de sentido.
 */

export const CAJA_SENTIDO_INGRESO = "INGRESO";
export const CAJA_SENTIDO_EGRESO = "EGRESO";

/** Sin sentido cargado (legado) se toma como egreso: salida de caja. */
export function cajaSentidoEsEgreso(sentido: string | null | undefined): boolean {
  return (sentido ?? CAJA_SENTIDO_EGRESO) === CAJA_SENTIDO_EGRESO;
}
