import assert from "node:assert/strict";
import { agendaEvento, fechaArgentina, type PagoAgenda } from "../src/lib/agenda-proveedores";
import { validarFechaLimite } from "../src/lib/fechas";
import { validarLote } from "../src/lib/movimientos-lote";
import { equivalenteCobro, resumenMovimientosEvento, type MovimientoEvento } from "../src/lib/detalle-evento";
const fecha = new Date("2026-10-26T12:00:00Z");
const base: PagoAgenda = { id: "deuda", monto: 0.3, metodoPago: "TRANSF_ARS", rol: "COMPROMISO", concepto: "Servicio", fecha, fechaVencimiento: new Date("2026-10-25T12:00:00Z"), proveedor: { nombre: "Proveedor" }, rubro: { nombre: "Sonido" } };
const evento = { id: "evento", nombre: "Fiesta", fecha, pagosProveedores: [base,
  { ...base, id: "p1", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 0.1, metodoPago: "EFECTIVO_ARS" },
  { ...base, id: "p2", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 0.2, metodoPago: "TRANSF_ARS", numeroFactura: "A-1" },
  { ...base, id: "usd", monto: 100, metodoPago: "TRANSF_USD", fechaVencimiento: new Date("2026-10-27T12:00:00Z") },
  { ...base, id: "p3", rol: "MOVIMIENTO", compromisoId: "usd", monto: 30, metodoPago: "EFECTIVO_USD" },
  { ...base, id: "p4", rol: "MOVIMIENTO", compromisoId: null, monto: 20, metodoPago: "TRANSF_ARS" },
] };
const agenda = agendaEvento(evento, fecha);
assert.equal(agenda.saldos[0].pendiente, "0.00");
assert.equal(agenda.saldos[0].pagado, "0.30");
assert.equal(agenda.saldos[0].efectivo, "0.10");
assert.equal(agenda.saldos[0].transferencia, "0.20");
assert.equal(agenda.saldos[0].conFactura, "0.20");
assert.equal(agenda.saldos[0].avance, 100);
assert.equal(agenda.saldos[1].pendiente, "70.00");
assert.equal(agenda.saldos[1].dias, 1);
assert.equal(agenda.totales[0].sinImputar, "20.00");
assert.equal(agenda.totales[0].pendiente, "0.00");
assert.equal(agenda.totales[1].pendiente, "70.00");
const excedente = agendaEvento({ ...evento, pagosProveedores: [base, { ...base, id: "exceso", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 1 }] }, fecha);
assert.equal(excedente.saldos[0].pendiente, "0.00");
assert.equal(excedente.saldos[0].excedente, "0.70");
assert.equal(excedente.saldos[0].avance, 100);
const legado = agendaEvento({ ...evento, pagosProveedores: [
  { ...base, proveedorId: "propio", monto: 1.005 },
  { ...base, id: "p-mismo", proveedorId: "propio", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 0.505, metodoPago: "TRANSFERENCIA" },
  { ...base, id: "p-distinto", proveedorId: "otro", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 0.005 },
  { ...base, id: "p-incorrecto", proveedorId: "propio", rol: "MOVIMIENTO", compromisoId: "deuda", monto: 100, metodoPago: "DESCONOCIDO" },
] }, fecha);
assert.equal(legado.saldos[0].acordado, "1.01");
assert.equal(legado.saldos[0].pagado, "0.51");
assert.equal(legado.totales[0].pendiente, "0.50");
assert.equal(legado.totales[0].pagado, "0.52");
assert.equal(legado.totales[0].sinImputar, "0.01");
assert.equal(legado.sinMoneda, 1);
const movimiento = { id: "1", monto: 0.1, metodo: "TRANSF_ARS", sentido: "ingreso", fuente: "Cliente", detalle: "Anticipo", fecha } as const satisfies MovimientoEvento;
const flujo = resumenMovimientosEvento([
  movimiento,
  { ...movimiento, id: "2", monto: 0.2 },
  { ...movimiento, id: "3", monto: 11, metodo: "EFECTIVO_USD", sentido: "egreso", fuente: "Proveedor" },
  { ...movimiento, id: "4", monto: 90, metodo: "DESCONOCIDO" },
]);
assert.equal(flujo.totales.ARS.ingreso.toFixed(2), "0.30");
assert.equal(flujo.totales.USD.egreso.toFixed(2), "11.00");
assert.equal(flujo.filas[2].saldoUsd.toFixed(2), "-11.00");
assert.equal(flujo.sinMoneda, 1);
assert.equal(equivalenteCobro(1.01, "EFECTIVO_USD", 1.5, 2)?.toFixed(2), "1.52");
assert.equal(equivalenteCobro(1, "EFECTIVO_USD", null, 2)?.toFixed(2), "2.00");
assert.equal(equivalenteCobro(1, "EFECTIVO_USD"), null);
assert.equal(fechaArgentina(new Date("2026-10-27T01:00:00Z")), "2026-10-26");
for (const valor of [false, 0, {}, [], "2026-02-30", "2026-13-01", "1999-01-01"]) assert.equal(validarFechaLimite(valor).ok, false);
for (const valor of [null, undefined, "", "2026-10-26"]) assert.equal(validarFechaLimite(valor).ok, true);
const fila = { tipo: "PROVEEDOR", monto: "100.25", metodoPago: "TRANSF_ARS", proveedorId: "p", rubroId: "r", rol: "COMPROMISO", fecha: "2026-10-26" };
for (const valor of [false, 0, {}, "2026-02-30"]) assert.equal(validarLote([{ ...fila, fechaVencimiento: valor }]).ok, false);
assert.equal(validarLote([{ ...fila, fechaVencimiento: "2026-10-30" }]).ok, true);
assert.equal(validarLote([{ ...fila, rol: "MOVIMIENTO", fechaVencimiento: "2026-10-30" }]).ok, false);
assert.equal(validarLote([{ ...fila, monto: "0.001" }]).ok, false);
console.log("Agenda: precisión decimal, ARS/USD, pagos parciales/excedentes, sin imputar, fechas y validación OK");
