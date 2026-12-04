import { Prisma } from "@prisma/client";
import { ROL_MOVIMIENTO } from "./pagos-proveedor-utils";
import { cajaSentidoEsEgreso } from "./caja-chica-pesos";
import { metodoPagoValido, monedaMovimientoRegistrado } from "./metodos-pago";
import { CERO, decimalEvento, equivalenteCobro, MONEDAS_EVENTO } from "./detalle-evento";
import { fechaArgentina } from "./fechas";
import type { Moneda } from "./montos-input";
import type { TotalesDTO } from "./presupuestos/totales";
import type { PresupuestoVigente } from "./presupuestos/vigente";

type EventoBaseCartera = {
  id: string;
  nombre: string;
  cliente: string;
  organizadora: string | null;
  fecha: Date;
  estado: string;
  tipo: string;
  presupuestoTotal?: number | null;
  tipoCambioUsd: number | null;
};

type MovimientoCartera = {
  eventoId: string;
  monto: number;
  metodoPago: string | null;
  tipoCambio?: number | null;
};
type CostoUtileroCartera = { eventoId: string; total: number };
type MovimientoCajaCartera = MovimientoCartera & { sentido: string | null };

export type DatosCartera = {
  eventos: EventoBaseCartera[];
  ingresos: MovimientoCartera[];
  proveedores: MovimientoCartera[];
  utileros: CostoUtileroCartera[];
  cajaChica: MovimientoCajaCartera[];
  presupuestos?: ReadonlyMap<string, Pick<PresupuestoVigente, "totales" | "pendienteConversion">> | null;
};

type Cobranza = {
  presupuesto: TotalesDTO | null;
  pendienteConversion: boolean;
  /** Sin presupuesto vigente: se usa Evento.presupuestoTotal (ARS, carga manual). */
  heredado: boolean;
  /**
   * Hay cobros en una moneda que el presupuesto no tiene (p. ej. presupuesto ARS
   * y seña en USD). No hay regla de imputación entre monedas: el saldo queda en
   * null (desconocido) en vez de mostrar uno inflado, y el evento no cuenta como saldado.
   */
  cobroOtraMoneda: boolean;
  cobrado: TotalesDTO;
  porCobrar: TotalesDTO | null;
};

/** Flujo en ARS y cobranza nominal por moneda. */
export type EventoCartera = {
  id: string;
  nombre: string;
  cliente: string;
  organizadora: string | null;
  fecha: string;
  estado: string;
  tipo: string;
  tipoCambioUsd: number | null;
  cobranza?: Cobranza;
  /** Campos de compatibilidad para lecturas históricas expresadas en ARS. */
  presupuesto: number;
  cobrado: number;
  /** null cuando hay movimientos USD que todavía no se pueden convertir. */
  porCobrar: number | null;
  avance: number | null;
  egresos: number;
  proveedores: number;
  utileros: number;
  cajaChica: number;
  /** null evita presentar un resultado parcial como definitivo. */
  resultado: number | null;
  margen: number | null;
  movimientosUsdSinTipoCambio: number;
};

export function etiquetaAvanceCartera(
  evento: Pick<EventoCartera, "avance" | "movimientosUsdSinTipoCambio">
): string {
  if (evento.movimientosUsdSinTipoCambio > 0) return "Falta TC";
  return evento.avance === null ? "Sin presupuesto" : `${evento.avance.toFixed(0)}%`;
}

function agruparPorEvento<T extends { eventoId: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const grupo = map.get(row.eventoId) ?? [];
    grupo.push(row);
    map.set(row.eventoId, grupo);
  }
  return map;
}

function arsDesdeCentavos(centavos: number): number {
  return centavos / 100;
}

function centavosArs(monto: number | string): number {
  const centavos = decimalEvento(monto).mul(100).toNumber();
  if (!Number.isFinite(centavos) || !Number.isSafeInteger(centavos)) {
    throw new Error("Monto fuera del rango seguro de centavos ARS");
  }
  return centavos;
}

function sumarCentavosSeguro(...valores: number[]): number {
  let total = 0;
  for (const valor of valores) {
    if (!Number.isSafeInteger(valor) || !Number.isSafeInteger(total + valor)) {
      throw new Error("Total fuera del rango seguro de centavos ARS");
    }
    total += valor;
  }
  return total;
}

/** Suma importes ya expresados en ARS preservando centavos y rango seguro. */
export function sumarImportesArsSeguro(importes: number[]): number {
  return arsDesdeCentavos(
    importes.reduce(
      (total, importe) => sumarCentavosSeguro(total, centavosArs(importe)),
      0
    )
  );
}

export function restarImportesArsSeguro(minuendo: number, sustraendo: number): number {
  return arsDesdeCentavos(
    sumarCentavosSeguro(centavosArs(minuendo), -centavosArs(sustraendo))
  );
}

/**
 * Convierte cada movimiento a centavos ARS antes de sumar.
 *
 * Cada movimiento USD usa SU tipo de cambio (el del día en que se pagó); si
 * no lo tiene, el TC de respaldo del evento. Sin ninguno de los dos queda
 * fuera del total y se informa para invalidar derivados.
 */
export function sumarMovimientosEnArs(
  movimientos: Array<{ monto: number; metodoPago: string | null | undefined; tipoCambio?: number | null }>,
  tipoCambioUsd: number | null | undefined
): { totalArs: number; movimientosUsdSinTipoCambio: number } {
  let totalCentavos = 0;
  let movimientosUsdSinTipoCambio = 0;

  for (const movimiento of movimientos) {
    if (!metodoPagoValido(movimiento.metodoPago)) {
      throw new Error(`Método de pago inválido en cartera: ${String(movimiento.metodoPago)}`);
    }
    if (!Number.isFinite(movimiento.monto) || movimiento.monto <= 0) {
      throw new Error("Monto inválido en un movimiento de cartera");
    }
    const montoArs = equivalenteCobro(movimiento.monto, movimiento.metodoPago, movimiento.tipoCambio, tipoCambioUsd);
    if (montoArs === null) {
      movimientosUsdSinTipoCambio++;
      continue;
    }
    totalCentavos = sumarCentavosSeguro(totalCentavos, centavosArs(montoArs.toString()));
  }

  return { totalArs: arsDesdeCentavos(totalCentavos), movimientosUsdSinTipoCambio };
}

/**
 * Un solo movimiento en ARS, con la misma regla de TC que la suma.
 * null = USD sin tipo de cambio (no se puede expresar en pesos).
 */
export function montoMovimientoEnArs(
  movimiento: { monto: number; metodoPago: string | null | undefined; tipoCambio?: number | null },
  tipoCambioUsd: number | null | undefined
): number | null {
  const r = sumarMovimientosEnArs([movimiento], tipoCambioUsd);
  return r.movimientosUsdSinTipoCambio > 0 ? null : r.totalArs;
}

function calcularCobranza(
  ingresos: MovimientoCartera[],
  vigente: Pick<PresupuestoVigente, "totales" | "pendienteConversion"> | undefined,
  presupuestoTotalHeredado: number | null | undefined
): Cobranza {
  const cobros = { ARS: CERO, USD: CERO };
  for (const ingreso of ingresos) {
    const moneda = monedaMovimientoRegistrado(ingreso.metodoPago);
    if (moneda) cobros[moneda] = cobros[moneda].add(decimalEvento(ingreso.monto));
  }
  const heredado = !vigente && (presupuestoTotalHeredado ?? 0) > 0;
  const presupuesto: TotalesDTO | null = vigente
    ? (vigente.pendienteConversion ? null : vigente.totales)
    : heredado
      ? { ARS: decimalEvento(presupuestoTotalHeredado ?? 0).toFixed(2), USD: "0.00" }
      : null;
  const cobroOtraMoneda = !!presupuesto && MONEDAS_EVENTO.some(
    moneda => cobros[moneda].gt(0) && decimalEvento(presupuesto[moneda]).lte(0)
  );
  const saldo = (moneda: Moneda) => Prisma.Decimal.max(decimalEvento(presupuesto?.[moneda] ?? "0").sub(cobros[moneda]), 0).toFixed(2);
  return {
    presupuesto,
    pendienteConversion: vigente?.pendienteConversion ?? false,
    heredado,
    cobroOtraMoneda,
    cobrado: { ARS: cobros.ARS.toFixed(2), USD: cobros.USD.toFixed(2) },
    porCobrar: presupuesto && !cobroOtraMoneda ? { ARS: saldo("ARS"), USD: saldo("USD") } : null,
  };
}

/** Arma la lectura en memoria; queda separada del acceso a BD para poder verificarla. */
export function construirCarteraEventos(datos: DatosCartera): EventoCartera[] {
  const ingresosPorEvento = agruparPorEvento(datos.ingresos);
  const proveedoresPorEvento = agruparPorEvento(datos.proveedores);
  const utilerosPorEvento = agruparPorEvento(datos.utileros);
  const cajaPorEvento = agruparPorEvento(datos.cajaChica);

  return datos.eventos.map((evento) => {
    const cobros = ingresosPorEvento.get(evento.id) ?? [];
    const cobranza = datos.presupuestos ? calcularCobranza(cobros, datos.presupuestos.get(evento.id), evento.presupuestoTotal) : undefined;
    const ingresos = sumarMovimientosEnArs(
      cobros,
      evento.tipoCambioUsd
    );
    const proveedores = sumarMovimientosEnArs(
      proveedoresPorEvento.get(evento.id) ?? [],
      evento.tipoCambioUsd
    );
    const caja = sumarMovimientosEnArs(
      (cajaPorEvento.get(evento.id) ?? []).filter((fila) => cajaSentidoEsEgreso(fila.sentido)),
      evento.tipoCambioUsd
    );
    const utilerosCentavos = (utilerosPorEvento.get(evento.id) ?? []).reduce(
      (total, fila) => sumarCentavosSeguro(total, centavosArs(fila.total)),
      0
    );

    const lecturaHistorica = datos.presupuestos === undefined;
    const presupuesto = lecturaHistorica ? arsDesdeCentavos(centavosArs(evento.presupuestoTotal ?? 0)) : 0;
    const utileros = arsDesdeCentavos(utilerosCentavos);
    const egresos = arsDesdeCentavos(
      sumarCentavosSeguro(
        centavosArs(proveedores.totalArs),
        centavosArs(utileros),
        centavosArs(caja.totalArs)
      )
    );
    const movimientosUsdSinTipoCambio =
      ingresos.movimientosUsdSinTipoCambio +
      proveedores.movimientosUsdSinTipoCambio +
      caja.movimientosUsdSinTipoCambio;
    const conversionCompleta = movimientosUsdSinTipoCambio === 0;
    const porCobrar = lecturaHistorica && conversionCompleta
      ? Math.max(
          0,
          arsDesdeCentavos(
            sumarCentavosSeguro(centavosArs(presupuesto), -centavosArs(ingresos.totalArs))
          )
        )
      : null;

    return {
      id: evento.id,
      nombre: evento.nombre,
      cliente: evento.cliente,
      organizadora: evento.organizadora,
      fecha: evento.fecha.toISOString(),
      estado: evento.estado,
      tipo: evento.tipo,
      tipoCambioUsd: evento.tipoCambioUsd,
      cobranza,
      presupuesto,
      cobrado: ingresos.totalArs,
      porCobrar,
      avance:
        conversionCompleta && presupuesto > 0
          ? Math.min(100, (ingresos.totalArs / presupuesto) * 100)
          : null,
      egresos,
      proveedores: proveedores.totalArs,
      utileros,
      cajaChica: caja.totalArs,
      resultado: conversionCompleta
        ? arsDesdeCentavos(
            sumarCentavosSeguro(centavosArs(ingresos.totalArs), -centavosArs(egresos))
          )
        : null,
      margen:
        conversionCompleta && presupuesto > 0
          ? ((presupuesto - egresos) / presupuesto) * 100
          : null,
      movimientosUsdSinTipoCambio,
    };
  });
}

/** Los errores de una consulta se propagan para evitar mostrar importes parciales. */
async function cargarDatosCarteraDesdePrisma(verMontosPresupuesto: boolean): Promise<DatosCartera> {
  const { prisma } = await import("./prisma");
  const [eventos, ingresos, proveedores, utileros, cajaChica] = await Promise.all([
    prisma.evento.findMany({
      orderBy: { fecha: "desc" },
      select: {
        id: true,
        nombre: true,
        cliente: true,
        organizadora: true,
        fecha: true,
        estado: true,
        tipo: true,
        tipoCambioUsd: true,
        // Respaldo para eventos sin presupuesto vigente; solo con permiso de montos.
        presupuestoTotal: verMontosPresupuesto,
      },
    }),
    prisma.ingreso.findMany({
      select: { eventoId: true, monto: true, metodoPago: true, tipoCambio: true },
    }),
    prisma.pagoProveedor.findMany({
      where: { rol: ROL_MOVIMIENTO },
      select: { eventoId: true, monto: true, metodoPago: true, tipoCambio: true },
    }),
    prisma.diaUtilero.groupBy({ by: ["eventoId"], _sum: { monto: true } }),
    prisma.cajaChicaEvento.findMany({
      select: { eventoId: true, monto: true, metodoPago: true, sentido: true, tipoCambio: true },
    }),
  ]);

  const presupuestos = verMontosPresupuesto
    ? await (await import("./presupuestos/vigente")).presupuestosVigentesPorEvento(eventos.map(evento => evento.id))
    : null;
  return {
    eventos,
    presupuestos,
    ingresos,
    proveedores,
    utileros: utileros.map((fila) => ({ eventoId: fila.eventoId, total: fila._sum.monto ?? 0 })),
    cajaChica,
  };
}

export async function fetchCarteraEventos(
  origen: { verMontosPresupuesto: boolean } | (() => Promise<DatosCartera>)
): Promise<EventoCartera[]> {
  const datos = typeof origen === "function" ? await origen() : await cargarDatosCarteraDesdePrisma(origen.verMontosPresupuesto);
  return construirCarteraEventos(datos);
}

export function resumenCobranza(eventos: EventoCartera[]) {
  const filas = eventos.flatMap(evento => evento.cobranza ? [evento.cobranza] : []);
  // Presupuesto y saldo solo de eventos con saldo calculable: si no, el avance se infla.
  const conSaldo = filas.filter(fila => fila.porCobrar !== null);
  const total = (campo: "presupuesto" | "cobrado" | "porCobrar", moneda: Moneda) =>
    (campo === "cobrado" ? filas : conSaldo).reduce((suma, fila) => suma.add(fila[campo]?.[moneda] ?? "0"), CERO).toFixed(2);
  const porMoneda = (campo: "presupuesto" | "cobrado" | "porCobrar"): TotalesDTO =>
    ({ ARS: total(campo, "ARS"), USD: total(campo, "USD") });
  const presupuesto = porMoneda("presupuesto");
  const porCobrar = porMoneda("porCobrar");
  const avance = (moneda: Moneda) => avanceCobranza(presupuesto[moneda], porCobrar[moneda]);
  return {
    presupuesto, porCobrar, cobrado: porMoneda("cobrado"), avance: { ARS: avance("ARS"), USD: avance("USD") },
    presupuestosPendientes: filas.filter(fila => fila.pendienteConversion).length,
    cobrosOtraMoneda: filas.filter(fila => fila.cobroOtraMoneda).length,
  };
}

export function avanceCobranza(presupuesto: string | undefined, saldo: string | undefined): number | null {
  const total = decimalEvento(presupuesto ?? "0");
  return total.gt(0) ? total.sub(saldo ?? "0").div(total).mul(100).toNumber() : null;
}

/** Totales comparables: excluye por completo eventos cuya conversión está pendiente. */
export function totalesCartera(eventos: EventoCartera[]) {
  const comparables = eventos.filter((evento) => evento.movimientosUsdSinTipoCambio === 0);
  const presupuestoCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.presupuesto)),
    0
  );
  const cobradoCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.cobrado)),
    0
  );
  const egresosCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.egresos)),
    0
  );
  const proveedoresCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.proveedores)),
    0
  );
  const utilerosCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.utileros)),
    0
  );
  const cajaChicaCentavos = comparables.reduce(
    (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.cajaChica)),
    0
  );
  const presupuesto = arsDesdeCentavos(presupuestoCentavos);
  const cobrado = arsDesdeCentavos(cobradoCentavos);
  const egresos = arsDesdeCentavos(egresosCentavos);

  return {
    eventos: eventos.length,
    eventosComparables: comparables.length,
    eventosSinTipoCambio: eventos.length - comparables.length,
    presupuesto,
    cobrado,
    porCobrar: arsDesdeCentavos(
      comparables.reduce(
        (total, evento) => sumarCentavosSeguro(total, centavosArs(evento.porCobrar ?? 0)),
        0
      )
    ),
    egresos,
    proveedores: arsDesdeCentavos(proveedoresCentavos),
    utileros: arsDesdeCentavos(utilerosCentavos),
    cajaChica: arsDesdeCentavos(cajaChicaCentavos),
    resultado: arsDesdeCentavos(sumarCentavosSeguro(cobradoCentavos, -egresosCentavos)),
    avance: presupuesto > 0 ? Math.min(100, (cobrado / presupuesto) * 100) : null,
  };
}

export type FiltrosCartera = {
  busqueda: string;
  estado: string;
  tipo: string;
  cobranza: "todos" | "saldo" | "saldados" | "sin-presupuesto";
  periodo: "todos" | "mes" | "proximos" | "pasados";
  orden: "fecha" | "porCobrar" | "avance";
  monedaOrden?: Moneda;
};

export function filtrarCartera(
  eventos: EventoCartera[],
  filtros: FiltrosCartera,
  hoy: Date = new Date()
): EventoCartera[] {
  const q = filtros.busqueda.trim().toLocaleLowerCase("es");
  const dia = fechaArgentina(hoy);
  const mes = dia.slice(0, 7);

  const lista = eventos.filter((evento) => {
    if (q) {
      const campos = [evento.nombre, evento.cliente, evento.organizadora ?? ""]
        .join(" ")
        .toLocaleLowerCase("es");
      if (!campos.includes(q)) return false;
    }
    if (filtros.estado !== "todos" && evento.estado !== filtros.estado) return false;
    if (filtros.tipo !== "todos" && evento.tipo !== filtros.tipo) return false;

    const c = evento.cobranza;
    const conPresupuesto = c
      ? MONEDAS_EVENTO.some(moneda => decimalEvento(c.presupuesto?.[moneda] ?? "0").gt(0))
      : evento.presupuesto > 0;
    const tieneSaldo = c
      ? MONEDAS_EVENTO.some(moneda => decimalEvento(c.porCobrar?.[moneda] ?? "0").gt(0))
      : evento.porCobrar !== null && evento.porCobrar > 0;
    // Cobros en otra moneda: saldo desconocido, se muestra entre los "con saldo" para revisarlo.
    if (filtros.cobranza === "saldo" && !tieneSaldo && !c?.cobroOtraMoneda) return false;
    if (filtros.cobranza === "saldados" && !(conPresupuesto && !tieneSaldo && !c?.cobroOtraMoneda && (c || evento.porCobrar === 0))) return false;
    if (filtros.cobranza === "sin-presupuesto" && (conPresupuesto || c?.pendienteConversion)) return false;

    if (filtros.periodo !== "todos") {
      const fecha = fechaArgentina(new Date(evento.fecha));
      if (filtros.periodo === "mes" && !fecha.startsWith(mes)) return false;
      if (filtros.periodo === "proximos" && fecha < dia) return false;
      if (filtros.periodo === "pasados" && fecha >= dia) return false;
    }
    return true;
  });

  return lista.sort((a, b) => {
    const moneda = filtros.monedaOrden ?? "ARS";
    if (filtros.orden === "porCobrar") {
      const saldo = (e: EventoCartera) => decimalEvento(e.cobranza ? e.cobranza.porCobrar?.[moneda] ?? "-1" : e.porCobrar ?? -1);
      return saldo(b).cmp(saldo(a));
    }
    if (filtros.orden === "avance") {
      const avance = (e: EventoCartera) => e.cobranza
        ? avanceCobranza(e.cobranza.presupuesto?.[moneda], e.cobranza.porCobrar?.[moneda])
        : e.avance;
      return (avance(a) ?? 999) - (avance(b) ?? 999);
    }
    return new Date(b.fecha).getTime() - new Date(a.fecha).getTime();
  });
}
