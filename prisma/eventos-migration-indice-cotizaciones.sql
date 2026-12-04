-- Paso 16: índice para la agenda de proveedores del inicio.
-- El inicio busca cotizaciones (rol = 'COMPROMISO') vencidas antes de hoy o sin
-- vencimiento con saldo pendiente. Solo aditivo: crea un índice si no existe.
-- Re-ejecutable sin efectos.
CREATE INDEX IF NOT EXISTS "PagoProveedor_rol_fechaVencimiento_idx"
  ON "PagoProveedor"("rol", "fechaVencimiento");
