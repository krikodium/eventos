-- Número de factura en pagos a proveedores.
--
-- Solo aplica a pagos por transferencia: el efectivo no lleva comprobante
-- fiscal en este circuito. La regla se valida en el servidor
-- (src/lib/movimientos-lote.ts), no con un CHECK, para poder dar un error
-- legible y no romper filas legacy.
--
-- Idempotente: nullable, no toca datos existentes.

ALTER TABLE "PagoProveedor" ADD COLUMN IF NOT EXISTS "numeroFactura" TEXT;
