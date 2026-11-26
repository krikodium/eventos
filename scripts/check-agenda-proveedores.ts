import assert from "node:assert/strict";
import { agendaEvento, fechaArgentina, type PagoAgenda } from "../src/lib/agenda-proveedores";
import { validarFechaLimite } from "../src/lib/fechas";
import { validarLote } from "../src/lib/movimientos-lote";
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
assert.equal(fechaArgentina(new Date("2026-10-27T01:00:00Z")), "2026-10-26");
for (const valor of [false, 0, {}, [], "2026-02-30", "2026-13-01", "1999-01-01"]) assert.equal(validarFechaLimite(valor).ok, false);
for (const valor of [null, undefined, "", "2026-10-26"]) assert.equal(validarFechaLimite(valor).ok, true);
const fila = { tipo: "PROVEEDOR", monto: "100.25", metodoPago: "TRANSF_ARS", proveedorId: "p", rubroId: "r", rol: "COMPROMISO", fecha: "2026-10-26" };
for (const valor of [false, 0, {}, "2026-02-30"]) assert.equal(validarLote([{ ...fila, fechaVencimiento: valor }]).ok, false);
assert.equal(validarLote([{ ...fila, fechaVencimiento: "2026-10-30" }]).ok, true);
assert.equal(validarLote([{ ...fila, rol: "MOVIMIENTO", fechaVencimiento: "2026-10-30" }]).ok, false);
assert.equal(validarLote([{ ...fila, monto: "0.001" }]).ok, false);
console.log("Agenda: precisión decimal, ARS/USD, pagos parciales/excedentes, sin imputar, fechas y validación OK");
