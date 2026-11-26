import assert from "node:assert/strict";
import { saldosCajaPorMoneda } from "../src/lib/saldos-caja";

const movimiento = (monto: number, sentido = "INGRESO", metodoPago: string | null = "EFECTIVO_ARS") => ({ monto, sentido, metodoPago });

assert.deepEqual(saldosCajaPorMoneda([]), { saldoArs: "0.00", saldoUsd: "0.00" });
assert.deepEqual(saldosCajaPorMoneda([
  movimiento(1000), movimiento(200, "EGRESO", "TRANSF_ARS"),
  movimiento(100, "INGRESO", "EFECTIVO_USD"), movimiento(20.25, "EGRESO", "TRANSF_USD"),
]), { saldoArs: "800.00", saldoUsd: "79.75" });
assert.deepEqual(saldosCajaPorMoneda([
  movimiento(0.1), movimiento(0.2), movimiento(0.3, "EGRESO"),
]), { saldoArs: "0.00", saldoUsd: "0.00" });
assert.deepEqual(saldosCajaPorMoneda([
  { monto: 10.25, sentido: null, metodoPago: null },
]), { saldoArs: "-10.25", saldoUsd: "0.00" });
assert.deepEqual(saldosCajaPorMoneda([
  movimiento(1.005), movimiento(1.005, "EGRESO", "EFECTIVO_USD"),
]), { saldoArs: "1.01", saldoUsd: "-1.01" });
assert.throws(() => saldosCajaPorMoneda([movimiento(10, "INGRESO", "OTRA")]));
assert.throws(() => saldosCajaPorMoneda([movimiento(NaN)]));
assert.throws(() => saldosCajaPorMoneda([movimiento(Infinity)]));
assert.throws(() => saldosCajaPorMoneda([movimiento(Number.MAX_SAFE_INTEGER)]));
console.log("Caja: 9 escenarios OK (monedas, centavos, vacío, legado, redondeo y datos inválidos).");
