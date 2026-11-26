-- Tipo de cambio por movimiento.
--
-- El dólar varía mucho entre la seña y el último pago de un evento: un TC
-- único por evento distorsiona el costo en pesos. Cada movimiento en USD
-- guarda la cotización del día en que se hizo. Evento.tipoCambioUsd queda
-- como respaldo para movimientos viejos que no la tienen.
--
-- Idempotente: columnas nullable, no toca datos existentes.

ALTER TABLE "PagoProveedor" ADD COLUMN IF NOT EXISTS "tipoCambio" DOUBLE PRECISION;
ALTER TABLE "Ingreso" ADD COLUMN IF NOT EXISTS "tipoCambio" DOUBLE PRECISION;
ALTER TABLE "CajaChicaEvento" ADD COLUMN IF NOT EXISTS "tipoCambio" DOUBLE PRECISION;
