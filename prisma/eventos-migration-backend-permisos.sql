-- Backend 2026-11: usuarios activos, auditoría de cambios, permisos administrables
-- y moneda explícita en pagos a utileros.
--
-- ⚠️  APLICAR ANTES DE DESPLEGAR el código de esta versión: el login y cada
--     request leen "EventosUsuario"."activo". Sin la columna, nadie entra.
--
-- Aditivo: no borra columnas ni tablas. Idempotente: se puede correr varias
-- veces; los UPDATE de permisos (3a, 3b) se aplican una sola vez, controlados
-- por la tabla marca "_MigracionAplicada", así que no pisan lo que un admin
-- configure después.
--
-- Ejecutar en el SQL Editor de Neon (todo junto, es una transacción).

BEGIN;

-- 1. Desactivar / reactivar usuarios ------------------------------------------
ALTER TABLE "EventosUsuario"
  ADD COLUMN IF NOT EXISTS "activo" BOOLEAN NOT NULL DEFAULT true;

-- 2. Auditoría de cambios (cobros, caja chica, utileros, evento, usuarios) -----
--    Sin FK a propósito: el historial sobrevive al borrado del registro.
--    Los pagos a proveedores siguen auditándose en "PagoProveedorAuditoria".
CREATE TABLE IF NOT EXISTS "RegistroAuditoria" (
  "id"        TEXT NOT NULL,
  "entidad"   TEXT NOT NULL,
  "entidadId" TEXT NOT NULL,
  "eventoId"  TEXT,
  "usuarioId" TEXT NOT NULL,
  "accion"    TEXT NOT NULL,
  "detalle"   TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RegistroAuditoria_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RegistroAuditoria_entidad_entidadId_idx"
  ON "RegistroAuditoria"("entidad", "entidadId");
CREATE INDEX IF NOT EXISTS "RegistroAuditoria_eventoId_idx"
  ON "RegistroAuditoria"("eventoId");

-- 3. Permisos ------------------------------------------------------------------
-- 3a y 3b se aplican UNA SOLA VEZ, controlado por la tabla marca
-- "_MigracionAplicada": una segunda corrida no pisa lo que los admins hayan
-- configurado después (ni a usuarios creados más tarde).
-- Solo se tocan filas con "eventosPermisos" NULL (SQL o JSON) u objeto JSON.
--
-- Para revisar antes de aplicar quién tenía navReportes guardado (antes no
-- controlaba nada, la pantalla de Usuarios lo guardaba igual):
--   SELECT email, role, "eventosPermisos"->'navReportes'
--   FROM "EventosUsuario" WHERE "eventosPermisos" ? 'navReportes';

CREATE TABLE IF NOT EXISTS "_MigracionAplicada" (
  "nombre"     TEXT NOT NULL,
  "aplicadaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "_MigracionAplicada_pkey" PRIMARY KEY ("nombre")
);

DO $$
BEGIN
  INSERT INTO "_MigracionAplicada" ("nombre")
  VALUES ('backend-permisos-2026-11')
  ON CONFLICT ("nombre") DO NOTHING;

  IF FOUND THEN
    -- 3a. Finanzas y Reportes: antes era una lista fija de emails en
    --     src/lib/acceso-finanzas.ts; ahora es el permiso "navReportes".
    --     Se conserva EXACTAMENTE el acceso actual, pisando cualquier valor
    --     guardado: true para esas tres cuentas, false para todas las demás
    --     (incluidos otros admins, que por default lo tendrían).
    UPDATE "EventosUsuario"
    SET "eventosPermisos" = (CASE WHEN jsonb_typeof("eventosPermisos") = 'object' THEN "eventosPermisos" ELSE '{}'::jsonb END)
      || jsonb_build_object(
           'navReportes',
           lower("email") IN (
             'gestion@hermanascaradonti.com',
             'pagos@hermanascaradonti.com',
             'administracion@hermanascaradonti.com'
           )
         )
    WHERE "eventosPermisos" IS NULL OR jsonb_typeof("eventosPermisos") IN ('object', 'null');

    -- 3b. Decisión del usuario: los empleados no acceden a presupuestos ni ven
    --     sus montos salvo permiso explícito de un admin.
    UPDATE "EventosUsuario"
    SET "eventosPermisos" = (CASE WHEN jsonb_typeof("eventosPermisos") = 'object' THEN "eventosPermisos" ELSE '{}'::jsonb END)
      || '{"navPresupuestos": false, "verMontosPresupuesto": false, "eventoVerDetallePresupuestoCobros": false}'::jsonb
    WHERE "role" = 'EMPLEADO'
      AND ("eventosPermisos" IS NULL OR jsonb_typeof("eventosPermisos") IN ('object', 'null'));
  END IF;
END $$;

-- 3c. (idempotente, corre siempre) "navUsuarios" se eliminó (Usuarios es solo ADMIN). Se quita la clave
--     huérfana; el código ya la ignora, esto es solo limpieza.
UPDATE "EventosUsuario"
SET "eventosPermisos" = "eventosPermisos" - 'navUsuarios'
WHERE jsonb_typeof("eventosPermisos") = 'object'
  AND "eventosPermisos" ? 'navUsuarios';

-- 3d. OPCIONAL (no se ejecuta): el default de "eliminarPagosProveedor" pasó a
--     false, pero la pantalla de Usuarios guardaba siempre todas las claves,
--     así que muchos empleados lo tienen en true guardado. Para quitárselo a
--     todos los empleados, descomentar:
-- UPDATE "EventosUsuario"
-- SET "eventosPermisos" = "eventosPermisos" || '{"eliminarPagosProveedor": false}'::jsonb
-- WHERE "role" = 'EMPLEADO' AND jsonb_typeof("eventosPermisos") = 'object';

-- 4. Pagos a utileros: moneda explícita ----------------------------------------
--    Anticipo, transferencia y efectivo de "UtileroEnEvento" son siempre ARS.
--    La API ahora fija el método en cada escritura; acá se completan las filas
--    viejas, que lo tenían en NULL. Si hubiera alguna fila marcada en USD, se
--    aborta todo: hay que revisarla a mano antes (la API ya no admite USD).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "UtileroEnEvento"
    WHERE "metodoTransferencia" LIKE '%\_USD' OR "metodoEfectivo" LIKE '%\_USD'
  ) THEN
    RAISE EXCEPTION 'Hay pagos a utileros marcados en USD: revisarlos antes de aplicar esta migración';
  END IF;
END $$;

UPDATE "UtileroEnEvento"
SET "metodoTransferencia" = 'TRANSF_ARS'
WHERE "montoTransferencia" IS NOT NULL AND "metodoTransferencia" IS NULL;

UPDATE "UtileroEnEvento"
SET "metodoEfectivo" = 'EFECTIVO_ARS'
WHERE "montoEfectivo" IS NOT NULL AND "metodoEfectivo" IS NULL;

COMMIT;
