import { Prisma } from "@prisma/client";

/** Tablas que se bloquean por id. Lista blanca: el nombre nunca viene del cliente. */
const TABLAS = {
  Ingreso: Prisma.raw('"Ingreso"'),
  CajaChicaEvento: Prisma.raw('"CajaChicaEvento"'),
  DiaUtilero: Prisma.raw('"DiaUtilero"'),
  UtileroEnEvento: Prisma.raw('"UtileroEnEvento"'),
  PagoProveedor: Prisma.raw('"PagoProveedor"'),
  Evento: Prisma.raw('"Evento"'),
} as const;

/**
 * SELECT ... FOR UPDATE de una fila, como primera sentencia de la
 * transacción: dos correcciones concurrentes del mismo registro se
 * serializan y la foto "anterior" de la auditoría nunca queda vieja.
 */
export async function bloquearFila(
  tx: Prisma.TransactionClient,
  tabla: keyof typeof TABLAS,
  id: string
) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM ${TABLAS[tabla]} WHERE "id" = ${id} FOR UPDATE`);
}
