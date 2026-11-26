-- Aditiva e idempotente. Las cotizaciones existentes quedan sin fecha límite.
ALTER TABLE "PagoProveedor" ADD COLUMN IF NOT EXISTS "fechaVencimiento" TIMESTAMP(3);
CREATE TABLE IF NOT EXISTS "PagoProveedorAuditoria" (
  "id" TEXT PRIMARY KEY,
  "pagoId" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "accion" TEXT NOT NULL,
  "detalle" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PagoProveedorAuditoria_pagoId_idx" ON "PagoProveedorAuditoria"("pagoId");
