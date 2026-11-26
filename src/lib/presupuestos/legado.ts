import { Prisma } from "@prisma/client";

/**
 * Presupuestos heredados del generador viejo (`Presupuesto.items` JSON).
 *
 * El generador guardaba una lista plana de ítems en ARS, con honorarios y
 * cargas calculados por fuera. Este módulo:
 *   * detecta si un presupuesto tiene ítems pendientes de convertir;
 *   * los normaliza para mostrarlos en solo lectura;
 *   * arma el plan de conversión a sectores/líneas (puro, sin base de datos).
 *
 * La escritura del plan vive en la ruta /api/presupuestos/[id]/convertir, que
 * lo aplica en una transacción y marca `itemsConvertidosAt`. El JSON original
 * no se toca: la conversión no borra datos.
 */

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

export type ItemLegado = {
  concepto: string;
  cantidad: number | null;
  precioInterno: number | null;
  precioCliente: number | null;
};

export type CabeceraLegado = {
  items: unknown;
  itemsConvertidosAt: Date | null;
  honorariosTipo: string;
  honorariosMonto: number;
  honorariosConcepto: string;
  cargasSocialesPct: number;
  impuestosPct: number;
};

/** Número finito y no negativo, o null. Acepta number o string numérico. */
function numeroLegado(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Normaliza el JSON heredado. Descarta filas sin concepto ni importes. */
export function itemsLegado(raw: unknown): ItemLegado[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemLegado[] = [];
  for (const entrada of raw) {
    if (entrada === null || typeof entrada !== "object") continue;
    const it = entrada as Record<string, unknown>;
    // Versiones muy viejas guardaban un solo `precioUnitario`.
    const unitario = it.precioUnitario;
    const item: ItemLegado = {
      concepto: typeof it.concepto === "string" ? it.concepto.trim().slice(0, 200) : "",
      cantidad: numeroLegado(it.cantidad),
      precioInterno: numeroLegado(it.precioInterno ?? unitario),
      precioCliente: numeroLegado(it.precioCliente ?? unitario),
    };
    const vacio =
      !item.concepto && !(item.precioCliente ?? 0) && !(item.precioInterno ?? 0);
    if (!vacio) out.push(item);
  }
  return out;
}

/** true si el presupuesto tiene ítems heredados que todavía no se convirtieron. */
export function tieneItemsPendientes(p: Pick<CabeceraLegado, "items" | "itemsConvertidosAt">): boolean {
  return p.itemsConvertidosAt === null && itemsLegado(p.items).length > 0;
}

export type LineaPlan = {
  item: string;
  descripcion: string | null;
  cantidad: number;
  costoUnitario: number;
  precioUnitario: number;
  deshabilitado: boolean;
};

export type SectorPlan = { nombre: string; lineas: LineaPlan[] };

export type PlanConversion = {
  sectores: SectorPlan[];
  /** Totales que tenía el generador viejo, para dejar constancia en la auditoría. */
  resumen: {
    items: number;
    itemsConDatosInvalidos: number;
    subtotalCliente: string;
    honorarios: string;
    totalCliente: string;
  };
};

function aDecimal(n: number | null): Decimal {
  return n === null ? new D(0) : new D(n);
}

function a2(d: Decimal): number {
  return d.toDecimalPlaces(2, D.ROUND_HALF_UP).toNumber();
}

/**
 * Arma los sectores y líneas equivalentes al presupuesto heredado. Todo en ARS:
 * el generador viejo no tenía moneda por ítem.
 *
 * - Un sector "Ítems" con una línea por ítem (costo = precio interno, precio =
 *   precio al cliente). Un ítem con cantidad inválida se crea deshabilitado con
 *   cantidad 1 y una nota: no suma, pero no se pierde.
 * - Si había honorarios, cargas sociales o impuestos, un sector base
 *   "Honorarios y cargas": honorarios como línea de precio al cliente, cargas e
 *   impuestos como líneas de costo. Así el total y el margen convertidos
 *   coinciden con lo que mostraba el generador.
 */
export function planConversion(p: CabeceraLegado): PlanConversion {
  const items = itemsLegado(p.items);
  let subtotalCliente = new D(0);
  let subtotalInterno = new D(0);
  let invalidos = 0;

  const lineasItems: LineaPlan[] = items.map((it) => {
    const cantidadValida = it.cantidad !== null && it.cantidad > 0;
    const preciosValidos = it.precioCliente !== null && it.precioInterno !== null;
    if (!cantidadValida || !preciosValidos) invalidos += 1;

    const cantidad = cantidadValida ? a2(new D(it.cantidad as number)) : 1;
    const costoUnitario = a2(aDecimal(it.precioInterno));
    const precioUnitario = a2(aDecimal(it.precioCliente));
    const deshabilitado = !cantidadValida;

    if (!deshabilitado) {
      subtotalCliente = subtotalCliente.add(new D(cantidad).mul(precioUnitario).toDecimalPlaces(2, D.ROUND_HALF_UP));
      subtotalInterno = subtotalInterno.add(new D(cantidad).mul(costoUnitario).toDecimalPlaces(2, D.ROUND_HALF_UP));
    }

    const notas: string[] = [];
    if (!cantidadValida) notas.push(`Cantidad original inválida (${String(it.cantidad ?? "vacía")}): revisar.`);
    if (!preciosValidos) notas.push("Precio original inválido, se tomó 0: revisar.");

    return {
      item: it.concepto || "Ítem sin concepto",
      descripcion: notas.length ? notas.join(" ") : null,
      cantidad,
      costoUnitario,
      precioUnitario,
      deshabilitado,
    };
  });

  const sectores: SectorPlan[] = [];
  if (lineasItems.length) sectores.push({ nombre: "Ítems", lineas: lineasItems });

  const extras: LineaPlan[] = [];
  const montoHon = numeroLegado(p.honorariosMonto) ?? 0;
  const honorarios =
    p.honorariosTipo === "FIJO"
      ? new D(montoHon).toDecimalPlaces(2, D.ROUND_HALF_UP)
      : subtotalCliente.mul(montoHon).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
  if (honorarios.gt(0)) {
    const concepto = (p.honorariosConcepto || "Honorarios HC").slice(0, 160);
    extras.push({
      item: p.honorariosTipo === "FIJO" ? concepto : `${concepto} (${montoHon}%)`,
      descripcion: null,
      cantidad: 1,
      costoUnitario: 0,
      precioUnitario: honorarios.toNumber(),
      deshabilitado: false,
    });
  }

  const cargasPct = numeroLegado(p.cargasSocialesPct) ?? 0;
  const cargas = subtotalInterno.mul(cargasPct).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
  if (cargas.gt(0)) {
    extras.push({
      item: `Cargas sociales (${cargasPct}%)`,
      descripcion: "Costo interno: no se cobra al cliente.",
      cantidad: 1,
      costoUnitario: cargas.toNumber(),
      precioUnitario: 0,
      deshabilitado: false,
    });
  }

  const impuestosPct = numeroLegado(p.impuestosPct) ?? 0;
  const impuestos = subtotalInterno.mul(impuestosPct).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
  if (impuestos.gt(0)) {
    extras.push({
      item: `Impuestos (${impuestosPct}%)`,
      descripcion: "Costo interno: no se cobra al cliente.",
      cantidad: 1,
      costoUnitario: impuestos.toNumber(),
      precioUnitario: 0,
      deshabilitado: false,
    });
  }

  if (extras.length) sectores.push({ nombre: "Honorarios y cargas", lineas: extras });

  return {
    sectores,
    resumen: {
      items: items.length,
      itemsConDatosInvalidos: invalidos,
      subtotalCliente: subtotalCliente.toFixed(2),
      honorarios: honorarios.toFixed(2),
      totalCliente: subtotalCliente.add(honorarios).toFixed(2),
    },
  };
}
