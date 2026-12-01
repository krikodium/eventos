import { ErrorNegocio } from "./errores-api";
import { fechaDesdeInput } from "./fechas";
import {
  metodoPagoValido,
  parseMontoPositivo,
  tipoCambioMovimiento,
  type MetodoPago,
} from "./metodos-pago";
import { facturaValida } from "./movimientos-lote";

/**
 * Validación server-side de la CORRECCIÓN de un movimiento de plata (cobro,
 * caja chica, pago a proveedor). Mismas reglas que el alta del lote
 * (movimientos-lote.ts), aplicadas sobre el resultado final de la edición:
 *
 * - monto > 0 con hasta dos decimales;
 * - el TC solo existe en métodos *_USD;
 * - el N° de factura solo existe en transferencias.
 *
 * Si se cambia el método a uno que no admite el TC o la factura guardados y el
 * body no los menciona, se limpian (y queda registrado en la auditoría). Si el
 * body los manda explícitamente y no corresponden, es un 400.
 */

export type MovimientoActual = {
  monto: number;
  metodoPago: string;
  tipoCambio: number | null;
  fecha: Date;
  concepto: string | null;
  numeroFactura?: string | null;
};

export type CambiosMovimiento = {
  monto?: number;
  metodoPago?: MetodoPago;
  tipoCambio?: number | null;
  fecha?: Date;
  concepto?: string | null;
  numeroFactura?: string | null;
};

const MAX_CONCEPTO = 500;

export function textoOpcional(valor: unknown, campo: string, max: number): string | null {
  if (valor === null || valor === "") return null;
  if (typeof valor !== "string") throw new ErrorNegocio(400, `Valor inválido en ${campo}`);
  const limpio = valor.trim();
  if (limpio.length > max) throw new ErrorNegocio(400, `${campo} admite hasta ${max} caracteres`);
  return limpio || null;
}

export function validarEdicionMovimiento(
  body: Record<string, unknown>,
  actual: MovimientoActual,
  { admiteFactura }: { admiteFactura: boolean }
): { cambios: CambiosMovimiento; final: Required<Omit<MovimientoActual, "numeroFactura">> & { numeroFactura: string | null } } {
  const presente = (k: string) => Object.hasOwn(body, k);
  const cambios: CambiosMovimiento = {};

  if (presente("monto")) {
    const m = parseMontoPositivo(body.monto);
    if (m === null) throw new ErrorNegocio(400, "El monto debe ser mayor a cero, con hasta dos decimales");
    cambios.monto = m;
  }

  if (presente("metodoPago")) {
    if (!metodoPagoValido(body.metodoPago)) throw new ErrorNegocio(400, "Método de pago inválido");
    cambios.metodoPago = body.metodoPago;
  }
  const metodoFinal = cambios.metodoPago ?? actual.metodoPago;

  if (presente("tipoCambio")) {
    const tc = tipoCambioMovimiento(body.tipoCambio, metodoFinal);
    if (!tc.ok) throw new ErrorNegocio(400, tc.error);
    cambios.tipoCambio = tc.tipoCambio;
  } else if (!metodoFinal.endsWith("_USD") && actual.tipoCambio !== null) {
    cambios.tipoCambio = null;
  }

  if (admiteFactura) {
    if (presente("numeroFactura")) {
      const f = facturaValida(body.numeroFactura, metodoFinal);
      if (!f.ok) throw new ErrorNegocio(400, f.error);
      cambios.numeroFactura = f.numeroFactura;
    } else if (!metodoFinal.startsWith("TRANSF_") && actual.numeroFactura) {
      cambios.numeroFactura = null;
    }
  }

  if (presente("fecha")) {
    const f = fechaDesdeInput(body.fecha);
    if (!f) throw new ErrorNegocio(400, "Fecha inválida");
    cambios.fecha = f;
  }

  if (presente("concepto")) {
    cambios.concepto = textoOpcional(body.concepto, "concepto", MAX_CONCEPTO);
  }

  return {
    cambios,
    final: {
      monto: cambios.monto ?? actual.monto,
      metodoPago: metodoFinal,
      tipoCambio: cambios.tipoCambio !== undefined ? cambios.tipoCambio : actual.tipoCambio,
      fecha: cambios.fecha ?? actual.fecha,
      concepto: cambios.concepto !== undefined ? cambios.concepto : actual.concepto,
      numeroFactura:
        cambios.numeroFactura !== undefined ? cambios.numeroFactura : (actual.numeroFactura ?? null),
    },
  };
}

/** Un monto en USD y otro en ARS no se pueden sumar sin convertir. */
export function mismaMoneda(metodoA: string, metodoB: string) {
  return metodoA.endsWith("_USD") === metodoB.endsWith("_USD");
}
