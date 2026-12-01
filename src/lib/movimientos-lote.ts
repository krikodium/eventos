import { parseDias, parseMontoPositivo, resolverMetodoPago, tipoCambioMovimiento } from "./metodos-pago";
import { esTipoIngresoValido } from "./ingresos";
import { fechaDesdeInput, validarFechaLimite } from "./fechas";
import { CAJA_SENTIDO_EGRESO, CAJA_SENTIDO_INGRESO } from "./caja-chica-pesos";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "./pagos-proveedor-utils";
import { esTipoTarea } from "./estados";

/**
 * Validación de un lote de movimientos cargados de una sola vez.
 *
 * Se valida TODO el lote antes de escribir nada: si una fila está mal, no se
 * guarda ninguna. Es plata — media carga es peor que ninguna, porque deja al
 * usuario sin saber qué entró.
 */

export type TipoMovimiento = "INGRESO" | "PROVEEDOR" | "CAJA" | "UTILERO";

export type FilaLote = Record<string, unknown> & { tipo?: string };

export type MovimientoValidado =
  | {
      tipo: "INGRESO";
      monto: number;
      metodoPago: string;
      tipoIngreso: string;
      concepto: string | null;
      numeroFactura: string | null;
      tipoCambio: number | null;
      fecha: Date;
    }
  | {
      tipo: "PROVEEDOR";
      monto: number;
      metodoPago: string;
      proveedorId: string;
      rubroId: string;
      concepto: string | null;
      numeroFactura: string | null;
      tipoCambio: number | null;
      fecha: Date;
      fechaVencimiento: Date | null;
      /** MOVIMIENTO = plata que salió. COMPROMISO = cotización acordada. */
      rol: string;
      /** Cotización a la que se imputa este pago. Solo para MOVIMIENTO. */
      compromisoId: string | null;
    }
  | {
      tipo: "CAJA";
      monto: number;
      metodoPago: string;
      sentido: string;
      empleadaEncargada: string;
      concepto: string | null;
      tipoCambio: number | null;
      fecha: Date;
    }
  | {
      tipo: "UTILERO";
      utileroId: string;
      tipoTarea: string;
      dias: number;
      monto: number;
    };

export type ResultadoLote =
  | { ok: true; movimientos: MovimientoValidado[] }
  | { ok: false; fila: number; error: string };

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

const MAX_FACTURA = 40;

/**
 * N° de factura: solo existe en pagos por transferencia. Con efectivo se
 * rechaza en vez de descartarse en silencio, para que nadie crea que quedó
 * guardado un comprobante que no se guardó.
 */
export function facturaValida(
  valor: unknown,
  metodoPago: string
): { ok: true; numeroFactura: string | null } | { ok: false; error: string } {
  const numero = texto(valor);
  if (numero === null) return { ok: true, numeroFactura: null };
  if (!metodoPago.startsWith("TRANSF_")) {
    return { ok: false, error: "El N° de factura solo corresponde a pagos por transferencia" };
  }
  if (numero.length > MAX_FACTURA) {
    return { ok: false, error: `El N° de factura admite hasta ${MAX_FACTURA} caracteres` };
  }
  return { ok: true, numeroFactura: numero };
}

function fechaValida(valor: unknown): Date | null {
  if (!valor) return new Date();
  return fechaDesdeInput(valor);
}

export function validarLote(filas: unknown): ResultadoLote {
  if (!Array.isArray(filas) || filas.length === 0) {
    return { ok: false, fila: 0, error: "El lote no tiene movimientos" };
  }
  if (filas.length > 50) {
    return { ok: false, fila: 0, error: "Máximo 50 movimientos por lote" };
  }

  const movimientos: MovimientoValidado[] = [];
  const tareasEnLote = new Set<string>();

  for (let i = 0; i < filas.length; i++) {
    const nro = i + 1;
    const entrada = filas[i];
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
      return { ok: false, fila: nro, error: "Movimiento inválido" };
    }
    const fila = entrada as FilaLote;
    const tipo = fila.tipo;

    if (tipo === "UTILERO") {
      const utileroId = texto(fila.utileroId);
      if (!utileroId) return { ok: false, fila: nro, error: "Falta el utilero" };
      const tipoTarea = fila.tipoTarea ?? "EVENTO";
      if (!esTipoTarea(tipoTarea)) {
        return { ok: false, fila: nro, error: "Tipo de tarea inválido" };
      }
      const clave = JSON.stringify([utileroId, tipoTarea === "ARMADO" ? "ARMADO_1" : tipoTarea]);
      if (tareasEnLote.has(clave)) return { ok: false, fila: nro, error: "La tarea del utilero está repetida" };
      tareasEnLote.add(clave);
      const monto = parseMontoPositivo(fila.monto);
      if (monto === null) {
        return { ok: false, fila: nro, error: "El monto debe ser mayor a cero" };
      }
      const dias = tipoTarea === "VIATICOS" || tipoTarea === "EXTRA" ? 1 : parseDias(fila.dias ?? 1);
      if (dias === null) {
        return { ok: false, fila: nro, error: "Los días deben ser mayores a cero (de a medio día)" };
      }
      movimientos.push({ tipo: "UTILERO", utileroId, tipoTarea, dias, monto });
      continue;
    }

    // Los tres restantes comparten monto, método y fecha.
    const monto = parseMontoPositivo(fila.monto);
    if (monto === null) {
      return { ok: false, fila: nro, error: "El monto debe ser mayor a cero" };
    }
    const metodoPago = resolverMetodoPago(fila.metodoPago, "TRANSF_ARS");
    if (metodoPago === null) {
      return { ok: false, fila: nro, error: "Método de pago inválido" };
    }
    const fecha = fechaValida(fila.fecha);
    if (fecha === null) return { ok: false, fila: nro, error: "Fecha inválida" };
    const concepto = texto(fila.concepto);
    const tc = tipoCambioMovimiento(fila.tipoCambio, metodoPago);
    if (!tc.ok) return { ok: false, fila: nro, error: tc.error };
    const tipoCambio = tc.tipoCambio;

    if (tipo === "INGRESO") {
      const tipoIngreso = texto(fila.tipoIngreso) ?? "PAGO";
      if (!esTipoIngresoValido(tipoIngreso)) {
        return { ok: false, fila: nro, error: "Tipo de cobro inválido" };
      }
      const factura = facturaValida(fila.numeroFactura, metodoPago);
      if (!factura.ok) return { ok: false, fila: nro, error: factura.error };
      movimientos.push({
        tipo: "INGRESO",
        monto,
        metodoPago,
        tipoIngreso,
        concepto,
        numeroFactura: factura.numeroFactura,
        tipoCambio,
        fecha,
      });
      continue;
    }

    if (tipo === "PROVEEDOR") {
      const proveedorId = texto(fila.proveedorId);
      const rubroId = texto(fila.rubroId);
      if (!proveedorId) return { ok: false, fila: nro, error: "Falta el proveedor" };
      if (!rubroId) return { ok: false, fila: nro, error: "Falta el rubro del proveedor" };
      const esCompromiso = fila.rol === ROL_COMPROMISO;
      const compromisoId = texto(fila.compromisoId);
      const limite = validarFechaLimite(fila.fechaVencimiento);
      if (!limite.ok || (limite.fecha !== null && !esCompromiso)) {
        return { ok: false, fila: nro, error: "La fecha límite debe ser válida y corresponde a una cotización" };
      }
      const fechaVencimiento = limite.fecha;
      if (esCompromiso && compromisoId) {
        return {
          ok: false,
          fila: nro,
          error: "Una cotización no se imputa a otra cotización",
        };
      }
      if (esCompromiso && texto(fila.numeroFactura)) {
        return { ok: false, fila: nro, error: "Una cotización no lleva N° de factura" };
      }
      const factura = facturaValida(fila.numeroFactura, metodoPago);
      if (!factura.ok) return { ok: false, fila: nro, error: factura.error };
      movimientos.push({
        tipo: "PROVEEDOR",
        monto,
        metodoPago,
        proveedorId,
        rubroId,
        concepto,
        numeroFactura: factura.numeroFactura,
        tipoCambio,
        fecha,
        fechaVencimiento,
        rol: esCompromiso ? ROL_COMPROMISO : ROL_MOVIMIENTO,
        compromisoId: esCompromiso ? null : compromisoId,
      });
      continue;
    }

    if (tipo === "CAJA") {
      const empleadaEncargada = texto(fila.empleadaEncargada);
      if (!empleadaEncargada) {
        return { ok: false, fila: nro, error: "Falta quién carga el movimiento de caja" };
      }
      // Un sentido desconocido se rechaza: antes caía a EGRESO y podía invertir
      // el signo de un movimiento sin que nadie lo notara.
      const sentidoIn = fila.sentido ?? CAJA_SENTIDO_EGRESO;
      if (sentidoIn !== CAJA_SENTIDO_INGRESO && sentidoIn !== CAJA_SENTIDO_EGRESO) {
        return { ok: false, fila: nro, error: "Sentido de caja inválido" };
      }
      const sentido = sentidoIn;
      movimientos.push({
        tipo: "CAJA",
        monto,
        metodoPago,
        sentido,
        empleadaEncargada,
        concepto,
        tipoCambio,
        fecha,
      });
      continue;
    }

    return { ok: false, fila: nro, error: `Tipo de movimiento desconocido: ${String(tipo)}` };
  }

  return { ok: true, movimientos };
}

/** Rol con el que se graban los pagos a proveedor del lote: plata que salió. */
export const ROL_LOTE_PROVEEDOR = ROL_MOVIMIENTO;
