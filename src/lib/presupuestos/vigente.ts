import { prisma } from "@/lib/prisma";
import { tieneItemsPendientes } from "./legado";
import { totalesDePresupuesto, type TotalesDTO } from "./totales";

/**
 * Presupuesto vigente de un evento: el que hay que mostrar en la ficha del
 * evento y en los listados.
 *
 * Un evento puede tener varias versiones de presupuesto. Hoy el modelo no
 * tiene un estado "aceptado", así que el vigente es la versión creada más
 * recientemente. NO se suman las versiones entre sí (eso duplicaba montos).
 * Si se agrega un estado de aceptación, este es el único lugar a cambiar.
 *
 * Los totales vienen separados por moneda y como string decimal ("1234.50"):
 * no se mezclan ARS y USD ni se pasan por float.
 */

export type PresupuestoVigente = {
  id: string;
  presupuestoNro: string | null;
  totales: TotalesDTO;
  /** Cantidad de versiones que tiene el evento (incluida la vigente). */
  versiones: number;
  /** true si es un presupuesto viejo cuyo total todavía no está calculado. */
  pendienteConversion: boolean;
  actualizadoEn: Date;
};

const seleccion = {
  id: true,
  eventoId: true,
  presupuestoNro: true,
  totalArs: true,
  totalUsd: true,
  itemsConvertidosAt: true,
  updatedAt: true,
  createdAt: true,
} as const;

type Fila = {
  id: string;
  eventoId: string | null;
  presupuestoNro: string | null;
  totalArs: import("@prisma/client").Prisma.Decimal;
  totalUsd: import("@prisma/client").Prisma.Decimal;
  itemsConvertidosAt: Date | null;
  updatedAt: Date;
};

/**
 * Ids (de los dados) con ítems del generador viejo sin convertir. El JSON
 * `items` solo se lee para los que no tienen `itemsConvertidosAt`: los
 * presupuestos nuevos y los ya convertidos no lo cargan.
 */
async function idsPendientes(filas: Fila[]): Promise<Set<string>> {
  const candidatos = filas.filter((f) => f.itemsConvertidosAt === null).map((f) => f.id);
  if (candidatos.length === 0) return new Set();
  const conItems = await prisma.presupuesto.findMany({
    where: { id: { in: candidatos } },
    select: { id: true, items: true, itemsConvertidosAt: true },
  });
  return new Set(conItems.filter(tieneItemsPendientes).map((p) => p.id));
}

function aVigente(fila: Fila, versiones: number, pendientes: Set<string>): PresupuestoVigente {
  return {
    id: fila.id,
    presupuestoNro: fila.presupuestoNro,
    totales: totalesDePresupuesto(fila),
    versiones,
    pendienteConversion: pendientes.has(fila.id),
    actualizadoEn: fila.updatedAt,
  };
}

/** Vigente de un evento, o null si el evento no tiene presupuestos. */
export async function presupuestoVigenteDeEvento(eventoId: string): Promise<PresupuestoVigente | null> {
  const filas = await prisma.presupuesto.findMany({
    where: { eventoId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: seleccion,
  });
  if (!filas.length) return null;
  return aVigente(filas[0], filas.length, await idsPendientes([filas[0]]));
}

/**
 * Vigente de varios eventos en una sola consulta (listados): evita N+1.
 * Los eventos sin presupuesto no aparecen en el Map.
 */
export async function presupuestosVigentesPorEvento(
  eventoIds: string[]
): Promise<Map<string, PresupuestoVigente>> {
  const resultado = new Map<string, PresupuestoVigente>();
  if (eventoIds.length === 0) return resultado;

  const filas = await prisma.presupuesto.findMany({
    where: { eventoId: { in: eventoIds } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: seleccion,
  });

  const porEvento = new Map<string, Fila[]>();
  for (const fila of filas) {
    if (!fila.eventoId) continue;
    const lista = porEvento.get(fila.eventoId) ?? [];
    lista.push(fila);
    porEvento.set(fila.eventoId, lista);
  }
  const pendientes = await idsPendientes([...porEvento.values()].map((lista) => lista[0]));
  for (const [eventoId, lista] of porEvento) {
    resultado.set(eventoId, aVigente(lista[0], lista.length, pendientes));
  }
  return resultado;
}
