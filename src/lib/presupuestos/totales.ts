import { Prisma } from "@prisma/client";
import { itemsLegado } from "./legado";

/**
 * Total vigente de un presupuesto, calculado en el servidor.
 *
 * Es la única fuente de `Presupuesto.totalArs` / `totalUsd`. Las rutas que
 * cambian sectores o líneas llaman a `recalcularTotales` dentro de la MISMA
 * transacción, después de escribir: así el total nunca queda desfasado.
 *
 * Reglas (las mismas que `resumenPresupuesto().totalVigente` en importes.ts y
 * que el backfill de prisma/eventos-migration-presupuestos-totales.sql):
 *   * suman los sectores base (sin grupoOpcion) y las alternativas elegidas;
 *   * las líneas deshabilitadas no suman;
 *   * cada línea se redondea a centavos (HALF_UP) antes de sumar;
 *   * ARS y USD se acumulan por separado. Nunca se convierten ni se mezclan.
 *
 * Se trabaja con Prisma.Decimal (decimal.js), no con float: las columnas de
 * líneas son Float heredadas, pero cada valor se pasa a Decimal por su
 * representación decimal corta antes de multiplicar.
 */

type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;

export type TotalesDecimal = { ARS: Decimal; USD: Decimal };

/** Totales serializados para JSON: string decimal con 2 decimales ("1234.50"). */
export type TotalesDTO = { ARS: string; USD: string };

export type LineaParaTotal = {
  cantidad: number;
  precioUnitario: number;
  moneda: string;
  deshabilitado: boolean;
};

export type SectorParaTotal = {
  grupoOpcion: string | null;
  elegido: boolean;
  lineas: LineaParaTotal[];
};

function aDecimal(valor: number): Decimal {
  // Un Float corrupto (NaN/Infinity) no debe envenenar el total.
  return Number.isFinite(valor) ? new D(valor) : new D(0);
}

/** Importe al cliente de una línea, redondeado a centavos. */
export function importeClienteLinea(linea: LineaParaTotal): Decimal {
  if (linea.deshabilitado) return new D(0);
  return aDecimal(linea.cantidad)
    .mul(aDecimal(linea.precioUnitario))
    .toDecimalPlaces(2, D.ROUND_HALF_UP);
}

export function calcularTotalesVigentes(sectores: SectorParaTotal[]): TotalesDecimal {
  let ars = new D(0);
  let usd = new D(0);
  for (const sector of sectores) {
    const vigente = sector.grupoOpcion === null || sector.elegido;
    if (!vigente) continue;
    for (const linea of sector.lineas) {
      const importe = importeClienteLinea(linea);
      if (linea.moneda === "USD") usd = usd.add(importe);
      else if (linea.moneda === "ARS") ars = ars.add(importe);
      // Una moneda desconocida no se suma a ninguna: mejor faltante que mezclada.
    }
  }
  return { ARS: ars, USD: usd };
}

export function totalesADTO(totales: { ARS: Decimal; USD: Decimal }): TotalesDTO {
  return { ARS: totales.ARS.toFixed(2), USD: totales.USD.toFixed(2) };
}

export function totalesDePresupuesto(p: { totalArs: Decimal; totalUsd: Decimal }): TotalesDTO {
  return totalesADTO({ ARS: p.totalArs, USD: p.totalUsd });
}

/**
 * Toma el lock de fila del presupuesto dentro de la transacción.
 *
 * Serializa los cambios concurrentes sobre un mismo presupuesto: sin esto, dos
 * líneas guardadas a la vez podrían recalcular cada una sin ver la otra y
 * dejar un total viejo. Devuelve false si el presupuesto no existe.
 */
export async function bloquearPresupuesto(
  tx: Prisma.TransactionClient,
  presupuestoId: string
): Promise<boolean> {
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Presupuesto" WHERE "id" = ${presupuestoId} FOR UPDATE
  `;
  return filas.length > 0;
}

/** Tope de numeric(16,2). Un total mayor no entra en la columna. */
const TOTAL_MAXIMO = new D("99999999999999.99");

/** El total superaría la columna: la ruta lo devuelve como 400, no 500. */
export class TotalFueraDeRango extends Error {
  constructor() {
    super("El total del presupuesto supera el máximo admitido");
  }
}

/**
 * Estado editable del presupuesto (llamar después de `bloquearPresupuesto`).
 * "pendiente" = tiene ítems del generador viejo sin convertir: no se edita
 * hasta convertirlo, para no mezclar dos modelos.
 */
export async function estadoEdicion(
  tx: Prisma.TransactionClient,
  presupuestoId: string
): Promise<"no-existe" | "pendiente" | "ok"> {
  const p = await tx.presupuesto.findUnique({
    where: { id: presupuestoId },
    select: { items: true, itemsConvertidosAt: true },
  });
  if (!p) return "no-existe";
  if (p.itemsConvertidosAt === null && itemsLegado(p.items).length > 0) return "pendiente";
  return "ok";
}

/**
 * Recalcula y guarda los totales del presupuesto. Llamar dentro de la
 * transacción que hizo el cambio, después de `bloquearPresupuesto`.
 */
export async function recalcularTotales(
  tx: Prisma.TransactionClient,
  presupuestoId: string
): Promise<TotalesDTO> {
  const sectores = await tx.presupuestoSector.findMany({
    where: { presupuestoId },
    select: {
      grupoOpcion: true,
      elegido: true,
      lineas: {
        select: { cantidad: true, precioUnitario: true, moneda: true, deshabilitado: true },
      },
    },
  });

  const totales = calcularTotalesVigentes(sectores);
  if (totales.ARS.gt(TOTAL_MAXIMO) || totales.USD.gt(TOTAL_MAXIMO)) throw new TotalFueraDeRango();

  const presupuesto = await tx.presupuesto.update({
    where: { id: presupuestoId },
    data: {
      totalArs: totales.ARS,
      totalUsd: totales.USD,
      // Espejo legado para lectores viejos de `total` (siempre ARS).
      total: totales.ARS.toNumber(),
    },
    select: { eventoId: true },
  });

  // Si es la versión vigente (la última) de un evento, se sincroniza
  // Evento.presupuestoTotal, que leen cartera, rendición y la ficha. Ese campo
  // heredado es solo ARS: la parte USD NO se convierte ni se suma; se lee con
  // presupuestoVigenteDeEvento() (ver docs/presupuestos.md).
  if (presupuesto.eventoId) {
    const vigente = await tx.presupuesto.findFirst({
      where: { eventoId: presupuesto.eventoId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    });
    if (vigente?.id === presupuestoId) {
      await tx.evento.update({
        where: { id: presupuesto.eventoId },
        data: { presupuestoTotal: totales.ARS.toNumber() },
      });
    }
  }
  return totalesADTO(totales);
}
