import { esCanalPagoValido, esMonedaValida } from "./canal-pago";

/**
 * Validación de una línea de presupuesto en el servidor.
 * La validación del formulario es UX; ésta es la que protege la base.
 */

export type LineaValidada = {
  item: string;
  descripcion: string | null;
  cantidad: number;
  costoUnitario: number;
  precioUnitario: number;
  moneda: "ARS" | "USD";
  canalPago: "EFECTIVO" | "TRANSFERENCIA" | "A_DEFINIR";
  proveedorId: string | null;
  aprobadoCliente: boolean;
  deshabilitado: boolean;
};

/**
 * Topes de entrada. El total se guarda en numeric(16,2) (máx. ~10^14): con
 * precio unitario ≤ 10^9 y cantidad ≤ 10^4 una línea no pasa de 10^13. Un valor
 * mayor es casi seguro un error de tipeo, no un presupuesto real.
 */
export const IMPORTE_MAXIMO = 1_000_000_000;
export const CANTIDAD_MAXIMA = 10_000;

/** Importe monetario: finito, no negativo, con hasta dos decimales y acotado. */
export function parseImporte(valor: unknown, maximo = IMPORTE_MAXIMO): number | null {
  let n: number;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor < 0) return null;
    // Más de dos decimales se rechaza en vez de redondear en silencio: si el
    // número tiene a lo sumo 2 decimales, toFixed(2) lo reproduce exacto.
    if (Number(valor.toFixed(2)) !== valor) return null;
    n = valor;
  } else if (typeof valor === "string") {
    const limpio = valor.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
    n = Number(limpio);
  } else {
    return null;
  }
  return Number.isFinite(n) && n <= maximo ? n : null;
}

/** Cantidad: finita, mayor a cero, hasta dos decimales. */
export function parseCantidad(valor: unknown): number | null {
  const n = parseImporte(valor, CANTIDAD_MAXIMA);
  if (n === null || n <= 0) return null;
  return n;
}

/** Nombre de sector o grupo de alternativas: texto recortado, null si vacío. */
export function textoSector(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, 80);
  return limpio || null;
}

export type ResultadoValidacion =
  | { ok: true; linea: LineaValidada }
  | { ok: false; error: string };

export function validarLinea(body: Record<string, unknown>): ResultadoValidacion {
  const item = typeof body.item === "string" ? body.item.trim().slice(0, 200) : "";
  if (!item) return { ok: false, error: "La línea necesita un nombre de ítem" };

  const cantidad = parseCantidad(body.cantidad ?? 1);
  if (cantidad === null) {
    return { ok: false, error: `La cantidad debe ser mayor a cero y hasta ${CANTIDAD_MAXIMA.toLocaleString("es-AR")} (2 decimales)` };
  }

  const costoUnitario = parseImporte(body.costoUnitario ?? 0);
  if (costoUnitario === null) {
    return { ok: false, error: "El costo debe ser un importe válido (hasta 2 decimales y 1.000 millones)" };
  }

  const precioUnitario = parseImporte(body.precioUnitario ?? 0);
  if (precioUnitario === null) {
    return { ok: false, error: "El precio al cliente debe ser un importe válido (hasta 2 decimales y 1.000 millones)" };
  }

  const moneda = body.moneda ?? "ARS";
  if (!esMonedaValida(moneda)) return { ok: false, error: "Moneda inválida" };

  const canalPago = body.canalPago ?? "EFECTIVO";
  if (!esCanalPagoValido(canalPago)) return { ok: false, error: "Canal de pago inválido" };

  let proveedorId: string | null = null;
  if (body.proveedorId !== undefined && body.proveedorId !== null && body.proveedorId !== "") {
    if (typeof body.proveedorId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(body.proveedorId)) {
      return { ok: false, error: "Proveedor inválido" };
    }
    proveedorId = body.proveedorId;
  }

  return {
    ok: true,
    linea: {
      item,
      descripcion:
        typeof body.descripcion === "string" && body.descripcion.trim()
          ? body.descripcion.trim().slice(0, 500)
          : null,
      cantidad,
      costoUnitario,
      precioUnitario,
      moneda,
      canalPago,
      proveedorId,
      aprobadoCliente: body.aprobadoCliente === true,
      deshabilitado: body.deshabilitado === true,
    },
  };
}
