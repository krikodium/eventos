import { fechaDesdeInput } from "@/lib/fechas";

/**
 * Validación server-side de la cabecera de un presupuesto (datos del cliente y
 * del evento). Los importes NO viajan acá: el total lo calcula el servidor a
 * partir de las líneas (ver totales.ts).
 */

export const FORMAS_PAGO = [
  "Efectivo",
  "Transferencia bancaria",
  "Cheque",
  "50% fact / 50% saldo",
  "30% fact / 70% saldo",
  "Otro",
] as const;

export type CabeceraValidada = {
  evento: string;
  cliente: string;
  empresa: string | null;
  fecha: Date;
  validez: number;
  presupuestoNro: string | null;
  formaPago: string | null;
};

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

function texto(valor: unknown, max: number): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor !== "string") return undefined;
  const limpio = valor.trim();
  return limpio ? limpio.slice(0, max) : null;
}

function validez(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : null;
}

/**
 * `parcial: true` (PUT) acepta un subconjunto de campos; los ausentes no se
 * tocan. En alta (POST) se exigen evento, cliente y fecha.
 */
export function validarCabecera(
  body: Record<string, unknown>,
  opciones: { parcial: true }
): Resultado<Partial<CabeceraValidada>>;
export function validarCabecera(
  body: Record<string, unknown>,
  opciones?: { parcial?: false }
): Resultado<CabeceraValidada>;
export function validarCabecera(
  body: Record<string, unknown>,
  opciones: { parcial?: boolean } = {}
): Resultado<Partial<CabeceraValidada>> {
  const parcial = opciones.parcial === true;
  const datos: Partial<CabeceraValidada> = {};

  for (const campo of ["evento", "cliente"] as const) {
    const v = texto(body[campo], 160);
    if (v) datos[campo] = v;
    else if (!parcial || campo in body) {
      return { ok: false, error: campo === "evento" ? "Falta el nombre del evento" : "Falta el cliente" };
    }
  }

  if ("fecha" in body || !parcial) {
    const fecha = fechaDesdeInput(body.fecha);
    if (!fecha) return { ok: false, error: "La fecha del presupuesto no es válida" };
    datos.fecha = fecha;
  }

  if ("validez" in body) {
    const v = validez(body.validez);
    if (v === null) return { ok: false, error: "La validez debe ser un número de días entre 1 y 365" };
    datos.validez = v;
  } else if (!parcial) {
    datos.validez = 15;
  }

  if ("empresa" in body) datos.empresa = texto(body.empresa, 160) ?? null;
  if ("presupuestoNro" in body) datos.presupuestoNro = texto(body.presupuestoNro, 40) ?? null;
  // Texto libre acotado: FORMAS_PAGO son sugerencias de la UI, pero los
  // presupuestos viejos guardaron otras variantes y no hay que romperlos.
  if ("formaPago" in body) datos.formaPago = texto(body.formaPago, 80) ?? null;

  return { ok: true, datos };
}
