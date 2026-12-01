export const METODOS_PAGO = [
  "EFECTIVO_ARS",
  "EFECTIVO_USD",
  "TRANSF_ARS",
  "TRANSF_USD",
] as const;

export type MetodoPago = (typeof METODOS_PAGO)[number];

export function metodoPagoValido(valor: unknown): valor is MetodoPago {
  return typeof valor === "string" && (METODOS_PAGO as readonly string[]).includes(valor);
}

/** Los dos nombres históricos sin sufijo representaban movimientos en pesos. */
export function monedaMovimientoRegistrado(metodo: string | null | undefined): "ARS" | "USD" | null {
  if (metodo === "EFECTIVO" || metodo === "TRANSFERENCIA") return "ARS";
  if (!metodoPagoValido(metodo)) return null;
  return metodo.endsWith("_USD") ? "USD" : "ARS";
}

export function resolverMetodoPago(
  valor: unknown,
  predeterminado: MetodoPago
): MetodoPago | null {
  const candidato = valor ?? predeterminado;
  return metodoPagoValido(candidato) ? candidato : null;
}

function textoDecimal(valor: unknown): string | null {
  if (typeof valor !== "number" && typeof valor !== "string") return null;
  const texto = String(valor).trim();
  return texto === "" ? null : texto;
}

/**
 * Parsea centavos desde texto decimal, sin multiplicar un float binario.
 * La política de montos admite como máximo dos decimales; no redondea entradas.
 */
export function parseMontoPositivo(valor: unknown): number | null {
  const texto = textoDecimal(valor);
  const partes = texto?.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!partes) return null;
  const enteros = BigInt(partes[1]);
  const decimales = BigInt((partes[2] ?? "").padEnd(2, "0"));
  const centavosBigInt = enteros * BigInt(100) + decimales;
  if (centavosBigInt <= BigInt(0) || centavosBigInt > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(centavosBigInt) / 100;
}

/**
 * TC propio de un movimiento. Solo existe para métodos *_USD: un TC en un
 * movimiento ARS se rechaza porque sugiere que se eligió mal la moneda.
 * Vacío es válido: el movimiento usa el TC de respaldo del evento.
 */
export function tipoCambioMovimiento(
  valor: unknown,
  metodoPago: string
): { ok: true; tipoCambio: number | null } | { ok: false; error: string } {
  if (valor === null || valor === undefined || (typeof valor === "string" && valor.trim() === "")) {
    return { ok: true, tipoCambio: null };
  }
  if (!metodoPago.endsWith("_USD")) {
    return { ok: false, error: "El tipo de cambio solo corresponde a montos en USD" };
  }
  const tc = parseTipoCambioUsd(valor);
  if (tc === null) return { ok: false, error: "Tipo de cambio inválido" };
  return { ok: true, tipoCambio: tc };
}

/** Monto ≥ 0 con hasta dos decimales (tarifas, anticipos). null = inválido. */
export function parseMontoNoNegativo(valor: unknown): number | null {
  const texto = textoDecimal(valor);
  if (texto !== null && /^0+(\.0{1,2})?$/.test(texto)) return 0;
  return parseMontoPositivo(valor);
}

/**
 * Monto opcional de un PATCH: undefined = no se toca, null/"" = se borra,
 * cualquier otro valor tiene que ser un monto ≥ 0 válido.
 */
export function parseMontoOpcional(
  valor: unknown
): { ok: true; valor: number | null | undefined } | { ok: false } {
  if (valor === undefined) return { ok: true, valor: undefined };
  if (valor === null || valor === "") return { ok: true, valor: null };
  const n = parseMontoNoNegativo(valor);
  return n === null ? { ok: false } : { ok: true, valor: n };
}

/** Días de trabajo: mayor a cero, en pasos de medio día, hasta 60. */
export function parseDias(valor: unknown): number | null {
  const texto = textoDecimal(valor);
  if (!texto || !/^\d+(\.\d+)?$/.test(texto)) return null;
  const n = Number(texto);
  return n > 0 && n <= 60 && Number.isInteger(n * 2) ? n : null;
}

/** TC USD→ARS: decimal positivo completo, con hasta seis decimales. */
export function parseTipoCambioUsd(valor: unknown): number | null {
  const texto = textoDecimal(valor);
  if (!texto || !/^\d+(?:\.\d{1,6})?$/.test(texto)) return null;
  const tipoCambio = Number(texto);
  return Number.isFinite(tipoCambio) && tipoCambio > 0 ? tipoCambio : null;
}
