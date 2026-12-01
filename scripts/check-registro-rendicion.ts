import assert from "node:assert/strict";
import { normalizarMontoAr, formatMontoInput } from "../src/lib/montos-input";
import { facturaValida, validarLote } from "../src/lib/movimientos-lote";
import { construirRendicion } from "../src/lib/rendicion";
import { sumarMovimientosEnArs } from "../src/lib/cartera-eventos";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional, tipoCambioMovimiento } from "../src/lib/metodos-pago";
import { fechaDesdeInput } from "../src/lib/fechas";
import { validarEvento } from "../src/lib/eventos-validacion";
import { validarProveedor } from "../src/lib/proveedores-validacion";
import { montoSugeridoUtilero } from "../src/lib/tarifas-utileros";

// --- Montos tipeados al estilo argentino ---
const casos: Array<[string, string | null]> = [
  ["150000", "150000"],
  ["1.500.000", "1500000"],
  ["1.500", "1500"],
  ["1500,50", "1500.50"],
  ["1.234,5", "1234.5"],
  ["12.5", "12.5"],
  ["$ 2.000", "2000"],
  ["US$ 300", "300"],
  ["0", null],
  ["0,00", null],
  ["-5", null],
  ["1,2,3", null],
  ["1.50.0", null],
  ["12,345", null],
  ["abc", null],
  ["", null],
];
for (const [entrada, esperado] of casos) assert.equal(normalizarMontoAr(entrada), esperado, entrada);
assert.equal(formatMontoInput("1500000,5"), "1.500.000,5");
assert.equal(formatMontoInput("texto"), "texto");

// --- Factura solo con transferencia ---
assert.deepEqual(facturaValida("A-1", "TRANSF_ARS"), { ok: true, numeroFactura: "A-1" });
assert.deepEqual(facturaValida("  ", "EFECTIVO_ARS"), { ok: true, numeroFactura: null });
assert.equal(facturaValida("A-1", "EFECTIVO_USD").ok, false);
assert.equal(facturaValida("x".repeat(41), "TRANSF_USD").ok, false);

const pago = { tipo: "PROVEEDOR", monto: "100", metodoPago: "TRANSF_ARS", proveedorId: "p", rubroId: "r" };
const ok = validarLote([{ ...pago, numeroFactura: "F-1" }]);
assert.ok(ok.ok && ok.movimientos[0].tipo === "PROVEEDOR" && ok.movimientos[0].numeroFactura === "F-1");
assert.equal(validarLote([{ ...pago, metodoPago: "EFECTIVO_ARS", numeroFactura: "F-1" }]).ok, false);
assert.equal(validarLote([{ ...pago, rol: "COMPROMISO", numeroFactura: "F-1" }]).ok, false);
assert.equal(validarLote([{ tipo: "INGRESO", monto: "5", metodoPago: "EFECTIVO_USD", numeroFactura: "F" }]).ok, false);
const caja = { tipo: "CAJA", monto: "5", metodoPago: "EFECTIVO_ARS", empleadaEncargada: "Ana" };
assert.equal(validarLote([{ ...caja, sentido: "OTRO" }]).ok, false);
const cajaDefault = validarLote([caja]);
assert.ok(cajaDefault.ok && cajaDefault.movimientos[0].tipo === "CAJA" && cajaDefault.movimientos[0].sentido === "EGRESO");

// --- Rendición ---
const fecha = (d: string) => new Date(`${d}T12:00:00Z`);
const r = construirRendicion({
  eventos: [
    { id: "b", nombre: "B", cliente: "c", fecha: fecha("2026-04-08"), estado: "FINALIZADO", presupuestoTotal: 1000, tipoCambioUsd: 1000 },
    { id: "a", nombre: "A", cliente: "c", fecha: fecha("2026-03-14"), estado: "FINALIZADO", presupuestoTotal: 5000, tipoCambioUsd: null },
    { id: "z", nombre: "Z", cliente: "c", fecha: fecha("2026-05-01"), estado: "BORRADOR", presupuestoTotal: null, tipoCambioUsd: null },
  ],
  ingresos: [
    { eventoId: "b", monto: 2, metodoPago: "TRANSF_USD" },
    { eventoId: "a", monto: 4000, metodoPago: "TRANSF_ARS" },
  ],
  pagos: [
    { eventoId: "b", monto: 0.1, metodoPago: "TRANSF_ARS", rubroId: "flete", rubroNombre: "Flete" },
    { eventoId: "b", monto: 0.2, metodoPago: "EFECTIVO_ARS", rubroId: "flete", rubroNombre: "Flete" },
    { eventoId: "b", monto: 1, metodoPago: "EFECTIVO_USD", rubroId: "flores", rubroNombre: "Flores" },
    { eventoId: "a", monto: 10, metodoPago: "TRANSF_USD", rubroId: "flores", rubroNombre: "Flores" },
  ],
  utileros: [{ eventoId: "b", monto: 100 }],
  caja: [
    { eventoId: "b", monto: 50, metodoPago: "EFECTIVO_ARS", sentido: "EGRESO" },
    { eventoId: "b", monto: 999, metodoPago: "EFECTIVO_ARS", sentido: "INGRESO" },
  ],
});
assert.deepEqual(r.eventos.map((e) => e.id), ["a", "b", "z"], "ordenados por fecha");
const b = r.eventos[1];
assert.equal(b.cobrado, 2000);
assert.equal(b.costoPorRubro.flete, 0.3, "sin error de float");
assert.equal(b.costoPorRubro.flores, 1000);
assert.equal(b.cajaChica, 50, "la entrada a caja no es costo");
assert.equal(b.costoTotal, 1150.3);
assert.equal(b.resultado, 849.7);
assert.equal(b.resultadoPresupuestado, -150.3);
const a = r.eventos[0];
assert.equal(a.movimientosUsdSinTc, 1, "USD sin TC se informa");
assert.equal(r.total.eventosIncluidos, 2, "A queda fuera del total");
assert.equal(r.total.cobrado, 2000);
assert.equal(r.total.costoPorRubro.flores, 1000, "el total por rubro excluye A");
assert.equal(r.total.presupuesto, 1000);
assert.equal(r.eventos[2].margen, null, "sin cobros no hay margen");
assert.deepEqual(r.rubros.map((x) => x.id), ["flores", "flete"]);


// --- TC por movimiento: manda el del pago; el del evento es respaldo ---
const conv = sumarMovimientosEnArs(
  [
    { monto: 100, metodoPago: "TRANSF_USD", tipoCambio: 1200 },
    { monto: 100, metodoPago: "TRANSF_USD", tipoCambio: null },
    { monto: 500, metodoPago: "TRANSF_ARS" },
  ],
  1000
);
assert.deepEqual(conv, { totalArs: 120000 + 100000 + 500, movimientosUsdSinTipoCambio: 0 });
assert.equal(
  sumarMovimientosEnArs([{ monto: 1, metodoPago: "EFECTIVO_USD", tipoCambio: null }], null).movimientosUsdSinTipoCambio,
  1,
  "sin TC propio ni de respaldo se informa"
);
assert.equal(
  sumarMovimientosEnArs([{ monto: 2, metodoPago: "EFECTIVO_USD", tipoCambio: 1500 }], null).totalArs,
  3000,
  "con TC propio no hace falta TC del evento"
);
assert.deepEqual(tipoCambioMovimiento("", "TRANSF_USD"), { ok: true, tipoCambio: null });
assert.deepEqual(tipoCambioMovimiento("1215.5", "TRANSF_USD"), { ok: true, tipoCambio: 1215.5 });
assert.equal(tipoCambioMovimiento("1200", "TRANSF_ARS").ok, false, "TC en ARS se rechaza");
assert.equal(tipoCambioMovimiento("-3", "EFECTIVO_USD").ok, false);
const loteTc = validarLote([{ ...pago, metodoPago: "TRANSF_USD", tipoCambio: "1300" }]);
assert.ok(loteTc.ok && loteTc.movimientos[0].tipo === "PROVEEDOR" && loteTc.movimientos[0].tipoCambio === 1300);

// --- Rendición mensual (por mes del evento) ---
const rm = construirRendicion({
  eventos: [
    { id: "x", nombre: "X", cliente: "c", fecha: fecha("2026-03-02"), estado: "FINALIZADO", presupuestoTotal: 0, tipoCambioUsd: null },
    { id: "y", nombre: "Y", cliente: "c", fecha: fecha("2026-03-28"), estado: "FINALIZADO", presupuestoTotal: 0, tipoCambioUsd: null },
    { id: "w", nombre: "W", cliente: "c", fecha: fecha("2026-03-30"), estado: "FINALIZADO", presupuestoTotal: 0, tipoCambioUsd: null },
  ],
  ingresos: [],
  pagos: [
    { eventoId: "x", monto: 10, metodoPago: "TRANSF_USD", tipoCambio: 1000, rubroId: "f", rubroNombre: "Flete" },
    { eventoId: "y", monto: 20, metodoPago: "TRANSF_USD", tipoCambio: 1100, rubroId: "f", rubroNombre: "Flete" },
    { eventoId: "w", monto: 5, metodoPago: "TRANSF_USD", tipoCambio: null, rubroId: "f", rubroNombre: "Flete" },
  ],
  utileros: [],
  caja: [],
});
const marzo = rm.meses[2];
assert.equal(marzo.costoPorRubro.f, 10000 + 22000, "cada pago con su TC");
assert.equal(marzo.eventosIncluidos, 2);
assert.equal(marzo.eventosExcluidos, 1, "W sin TC queda afuera y se cuenta");
assert.equal(rm.meses[0].eventosIncluidos + rm.meses[0].eventosExcluidos, 0);
assert.equal(rm.total.costoTotal, marzo.costoTotal);

// --- Validadores de utileros, fechas, eventos y proveedores ---
assert.equal(parseDias("1"), 1);
assert.equal(parseDias(1.5), 1.5);
assert.equal(parseDias("0"), null);
assert.equal(parseDias("1.3"), null, "solo de a medio día");
assert.equal(parseDias("abc"), null);
assert.equal(parseMontoNoNegativo("0"), 0);
assert.equal(parseMontoNoNegativo("-1"), null);
assert.equal(parseMontoNoNegativo("NaN"), null);
assert.deepEqual(parseMontoOpcional(undefined), { ok: true, valor: undefined });
assert.deepEqual(parseMontoOpcional(""), { ok: true, valor: null });
assert.deepEqual(parseMontoOpcional("1500.5"), { ok: true, valor: 1500.5 });
assert.equal(parseMontoOpcional("x").ok, false);

assert.equal(fechaDesdeInput("2026-03-14")?.toISOString(), "2026-03-14T12:00:00.000Z", "mediodía UTC");
assert.equal(fechaDesdeInput("2026-02-30"), null, "fecha imposible");
assert.equal(fechaDesdeInput("hola"), null);
assert.equal(fechaDesdeInput("1999-01-01"), null, "fuera de rango");

const ev = validarEvento(
  { nombre: " Boda ", cliente: "Ana", fecha: "2026-05-01", tipo: "PARTICULAR", presupuestoTotal: "1500000", organizadora: "Azares" },
  { parcial: false }
);
assert.ok(ev.ok && ev.datos.presupuestoTotal === 1500000 && ev.datos.organizadora === "Azares" && ev.datos.estado === "BORRADOR" && ev.datos.nombre === "Boda");
assert.equal(validarEvento({ nombre: "x", cliente: "y", fecha: "2026-05-01", tipo: "OTRO" }, { parcial: false }).ok, false);
assert.equal(validarEvento({ estado: "INVENTADO" }, { parcial: true }).ok, false);
assert.equal(validarEvento({ presupuestoTotal: "abc" }, { parcial: true }).ok, false);
assert.equal(validarEvento({ fecha: "2026-05-02", fechaFin: "2026-05-01" }, { parcial: true }).ok, false);
const lugarSeguro = validarEvento({
  diasArmado: 3,
  lugar: " Predio de prueba ",
  direccion: "Ruta provincial, km 5",
  seguroBeneficiarios: "Beneficiario Uno\nBeneficiario Dos",
  seguroContacto: "seguros@example.test",
  seguroRequisitos: "Comprobante de pago\nNómina del personal",
}, { parcial: true });
assert.ok(lugarSeguro.ok);
assert.equal(lugarSeguro.datos.diasArmado, 3);
assert.equal(lugarSeguro.datos.lugar, "Predio de prueba");
assert.equal(lugarSeguro.datos.seguroBeneficiarios, "Beneficiario Uno\nBeneficiario Dos");
assert.equal(validarEvento({ diasArmado: 4 }, { parcial: true }).ok, false);
assert.equal(validarEvento({ diasArmado: true }, { parcial: true }).ok, false);
assert.equal(validarEvento({ seguroContacto: "correo mal formado" }, { parcial: true }).ok, false);
assert.equal(validarEvento({ direccion: 42 }, { parcial: true }).ok, false);
assert.equal(validarEvento({ seguroRequisitos: "a".repeat(4001) }, { parcial: true }).ok, false);
assert.deepEqual(validarEvento({ seguroRequisitos: " " }, { parcial: true }), { ok: true, datos: { seguroRequisitos: null } });

for (const tipoTarea of ["ARMADO_3", "VIATICOS", "EXTRA"]) {
  const lote = validarLote([{ tipo: "UTILERO", utileroId: "u1", tipoTarea, dias: 1, monto: "1500.25" }]);
  assert.ok(lote.ok && lote.movimientos[0].tipo === "UTILERO" && lote.movimientos[0].tipoTarea === tipoTarea);
}
const tarea = { tipo: "UTILERO", utileroId: "u1", tipoTarea: "ARMADO", dias: 1, monto: "1500.25" };
assert.deepEqual(validarLote([tarea, { ...tarea, tipoTarea: "ARMADO_1" }]), {
  ok: false, fila: 2, error: "La tarea del utilero está repetida",
});
assert.equal(validarLote([tarea, { ...tarea, tipoTarea: "ARMADO_3" }]).ok, true);
assert.equal(validarLote([{ ...tarea, tipoTarea: [] }]).ok, false);
assert.equal(validarLote([null]).ok, false);
assert.equal(montoSugeridoUtilero({ tarifaPorDia: 0.1 }, "EVENTO", 3), "0.30");
assert.equal(montoSugeridoUtilero({ tarifaPorDia: 0.01 }, "EVENTO", 0.5), "0.01");
assert.equal(montoSugeridoUtilero({ tarifaPorDia: 200, tarifaArmado: 150 }, "ARMADO_3", 1), "150.00");
assert.equal(montoSugeridoUtilero({ tarifaPorDia: 200 }, "VIATICOS", 1), null);

const prov = validarProveedor({ nombre: "Flores SA", rubroId: "r1", cuit: "30123456789" }, { parcial: false });
assert.ok(prov.ok && prov.datos.cuit === "30-12345678-9");
assert.equal(validarProveedor({ nombre: "X", rubroId: "r", cuit: "123" }, { parcial: false }).ok, false);
assert.equal(validarProveedor({ nombre: "  ", rubroId: "r" }, { parcial: false }).ok, false);

console.log("Registro y rendición: montos AR, factura, lote, caja, TC por movimiento, matriz mensual, fechas, eventos y proveedores OK.");
