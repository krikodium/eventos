/**
 * Entrada y formato de montos en la UI.
 *
 * El servidor solo acepta "1234.56" (ver parseMontoPositivo). Acá se traduce
 * lo que la gente tipea en Argentina —"1.500.000", "1500000,50", "1.234,5"—
 * a ese formato, sin pasar por float en ningún momento.
 */

export type Moneda = "ARS" | "USD";

export function monedaDeMetodo(metodoPago: string | null | undefined): Moneda {
  return metodoPago?.endsWith("_USD") ? "USD" : "ARS";
}

/**
 * Devuelve el monto normalizado como string decimal ("1234.56") o null si no
 * es un número positivo con hasta dos decimales.
 *
 * Reglas: la coma siempre es decimal. Sin coma, un punto seguido de
 * exactamente tres dígitos es separador de miles ("1.500" = 1500); cualquier
 * otro punto único es decimal ("12.5").
 */
export function normalizarMontoAr(texto: string): string | null {
  const limpio = texto.replace(/[\s$]/g, "").replace(/^US/i, "");
  if (!limpio) return null;

  let entero: string;
  let decimal = "";

  if (limpio.includes(",")) {
    const partes = limpio.split(",");
    if (partes.length !== 2) return null;
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(partes[0])) return null;
    entero = partes[0].replaceAll(".", "");
    decimal = partes[1];
  } else {
    const puntos = (limpio.match(/\./g) ?? []).length;
    if (puntos === 0) {
      entero = limpio;
    } else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
      entero = limpio.replaceAll(".", "");
    } else if (puntos === 1) {
      [entero, decimal] = limpio.split(".");
    } else {
      return null;
    }
  }

  if (!/^\d+$/.test(entero) || !/^\d{0,2}$/.test(decimal)) return null;
  const normalizado = decimal ? `${entero}.${decimal}` : entero;
  return /^0+(\.0+)?$/.test(normalizado) ? null : normalizado.replace(/^0+(?=\d)/, "");
}

export function formatMonto(
  valor: number,
  moneda: Moneda = "ARS",
  opciones: { decimales?: boolean } = {}
): string {
  const numero = Math.abs(valor).toLocaleString("es-AR", {
    minimumFractionDigits: opciones.decimales ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const signo = valor < 0 ? "− " : "";
  return moneda === "USD" ? `${signo}US$ ${numero}` : `${signo}$ ${numero}`;
}

/** Formatea el texto de un input de monto ya válido, para mostrarlo prolijo al salir del campo. */
export function formatMontoInput(texto: string): string {
  const n = normalizarMontoAr(texto);
  if (n === null) return texto;
  const [entero, decimal] = n.split(".");
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimal ? `${miles},${decimal}` : miles;
}

type TarifasUtilero = {
  tarifaPorDia: number;
  tarifaArmado?: number | null;
  tarifaDesarmeEvento?: number | null;
  tarifaDesarmeDepo?: number | null;
  tarifaGuardia?: number | null;
};

/** Monto sugerido por tarea. Mismo criterio que /api/dias-utilero. */
export function montoSugeridoUtilero(u: TarifasUtilero, tarea: string, dias: number): number {
  switch (tarea) {
    case "ARMADO":
    case "ARMADO_1":
    case "ARMADO_2":
      return u.tarifaArmado ?? u.tarifaPorDia;
    case "GUARDIA":
      return u.tarifaGuardia ?? u.tarifaPorDia;
    case "DESARME_EVENTO":
      return u.tarifaDesarmeEvento ?? u.tarifaPorDia;
    case "DESARME_DEPO":
      return u.tarifaDesarmeDepo ?? u.tarifaPorDia;
    default:
      return dias * u.tarifaPorDia;
  }
}
