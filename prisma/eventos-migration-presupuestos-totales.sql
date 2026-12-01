-- Presupuestos: totales por moneda, marca de conversión y auditoría.
--
-- Contexto: el editor por sectores/líneas pasa a ser el único modelo de
-- presupuesto. Este script es ADITIVO: no borra ni modifica columnas
-- existentes (`total` e `items` quedan como legado, ver docs/presupuestos.md).
--
--   * totalArs / totalUsd: total vigente al cliente, por moneda y SIN mezclar.
--     numeric(16,2): nada de float para montos nuevos. Los calcula el servidor
--     dentro de la misma transacción de cada cambio de sector o línea.
--   * itemsConvertidosAt: cuándo se pasó el `items` JSON heredado (generador
--     viejo) a sectores/líneas. NULL = todavía no se convirtió. Es la guarda
--     de idempotencia de la conversión.
--   * PresupuestoAuditoria: rastro de quién cambió qué y cuándo. Sin FK, igual
--     que PagoProveedorAuditoria: el historial sobrevive al borrado.
--
-- Idempotente: se puede correr varias veces.
-- Orden: después de eventos-migration-presupuesto-lineas.sql (y de
-- eventos-migration-presupuestos-evento.sql). Correrlo ANTES de desplegar el
-- código que lo usa: Prisma consulta estas columnas en cada pantalla del módulo.
-- Va en una transacción: si se corta en el SQL Editor, no queda a medias.

BEGIN;

ALTER TABLE "Presupuesto"
  ADD COLUMN IF NOT EXISTS "totalArs" NUMERIC(16, 2) NOT NULL DEFAULT 0;

ALTER TABLE "Presupuesto"
  ADD COLUMN IF NOT EXISTS "totalUsd" NUMERIC(16, 2) NOT NULL DEFAULT 0;

ALTER TABLE "Presupuesto"
  ADD COLUMN IF NOT EXISTS "itemsConvertidosAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "PresupuestoAuditoria" (
  "id"            TEXT NOT NULL,
  "presupuestoId" TEXT NOT NULL,
  "usuarioId"     TEXT NOT NULL,
  "accion"        TEXT NOT NULL,
  "detalle"       TEXT NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PresupuestoAuditoria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PresupuestoAuditoria_presupuestoId_idx"
  ON "PresupuestoAuditoria"("presupuestoId");

-- Backfill de totales para presupuestos que ya tienen sectores.
-- Misma regla que src/lib/presupuestos/totales.ts: suman las líneas activas de
-- los sectores base (sin grupoOpcion) y de las alternativas elegidas; cada
-- línea se redondea a centavos (ROUND de numeric = HALF_UP) antes de sumar.
--   * Float → numeric vía ::text: misma representación corta que usa JS
--     (Prisma.Decimal), no los 15 dígitos del cast directo.
--   * NaN/Infinity cuentan 0, como en totales.ts.
--   * Se agrupa por el presupuesto del SECTOR, igual que recalcularTotales.
--   * Un presupuesto con sectores pero sin líneas vigentes queda en 0.
--   * `total` (Float legado) se espeja con el total ARS.
-- Los presupuestos que solo tienen `items` JSON (sin sectores) no se tocan:
-- quedan en 0 hasta que un admin los convierta desde la app.
-- Copia de `total` antes de reescribirlo (una sola vez: si ya existe, no se toca).
CREATE TABLE IF NOT EXISTS "_bk_presupuesto_total" AS
  SELECT "id", "total", now() AS "copiadoAt" FROM "Presupuesto";

UPDATE "Presupuesto" p
SET
  "totalArs" = t."ars",
  "totalUsd" = t."usd",
  "total"    = t."ars"::double precision
FROM (
  SELECT
    s."presupuestoId" AS id,
    COALESCE(SUM(ROUND(
      (CASE WHEN l."cantidad" IN ('NaN', 'Infinity', '-Infinity') THEN 0 ELSE l."cantidad"::text::numeric END) *
      (CASE WHEN l."precioUnitario" IN ('NaN', 'Infinity', '-Infinity') THEN 0 ELSE l."precioUnitario"::text::numeric END),
      2)) FILTER (WHERE l."moneda" = 'ARS'), 0) AS ars,
    COALESCE(SUM(ROUND(
      (CASE WHEN l."cantidad" IN ('NaN', 'Infinity', '-Infinity') THEN 0 ELSE l."cantidad"::text::numeric END) *
      (CASE WHEN l."precioUnitario" IN ('NaN', 'Infinity', '-Infinity') THEN 0 ELSE l."precioUnitario"::text::numeric END),
      2)) FILTER (WHERE l."moneda" = 'USD'), 0) AS usd
  FROM "PresupuestoSector" s
  LEFT JOIN "PresupuestoLinea" l
    ON l."sectorId" = s."id"
   AND l."deshabilitado" = false
   AND (s."grupoOpcion" IS NULL OR s."elegido" = true)
  GROUP BY s."presupuestoId"
) t
WHERE p."id" = t.id
  AND (
    p."totalArs" IS DISTINCT FROM t."ars"
    OR p."totalUsd" IS DISTINCT FROM t."usd"
    OR p."total" IS DISTINCT FROM t."ars"::double precision
  );

COMMIT;
