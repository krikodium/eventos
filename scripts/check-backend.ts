/**
 * Chequeos de la lógica pura del backend (permisos, secciones, ediciones,
 * moneda de utileros, redondeo). NO toca la base: se puede correr siempre.
 *
 *   npm run check:backend
 */
import assert from "node:assert/strict";
import {
  DEFAULT_EMPLEADO,
  PERMISO_KEYS,
  PRESET_OPERATIVO_EVENTOS,
  permisosLabels,
  puedeVerSeccion,
  resolvePermisos,
  seccionDeRuta,
  seccionesVisibles,
} from "../src/lib/permisos";
import { puedeVerFinanzas } from "../src/lib/acceso-finanzas";
import { validarEdicionMovimiento } from "../src/lib/movimientos-edicion";
import { ErrorNegocio } from "../src/lib/errores-api";
import { metodosPagoUtilero, TAREAS_UTILERO } from "../src/lib/utileros-evento";
import { decimalMonto } from "../src/lib/cotizaciones";

// --- Catálogo de permisos consistente ---
for (const k of PERMISO_KEYS) {
  assert.equal(typeof DEFAULT_EMPLEADO[k], "boolean", `default de ${k}`);
  assert.equal(typeof PRESET_OPERATIVO_EVENTOS[k], "boolean", `preset de ${k}`);
  assert.ok(permisosLabels()[k], `label de ${k}`);
}
assert.equal((PERMISO_KEYS as readonly string[]).includes("navUsuarios"), false);

// --- Defaults de empleado (decisiones del usuario / auditoría) ---
const emp = resolvePermisos("EMPLEADO", null);
assert.equal(emp.navPresupuestos, false);
assert.equal(emp.verMontosPresupuesto, false);
assert.equal(emp.eventoVerDetallePresupuestoCobros, false);
assert.equal(emp.eliminarPagosProveedor, false);
assert.equal(emp.planillaUtilerosRegistrarPagos, false);
assert.equal(emp.navReportes, false);

// Guardado parcial: pisa solo lo guardado; claves basura se ignoran.
const empCustom = resolvePermisos("EMPLEADO", { navReportes: true, navUsuarios: true, cajaChicaVer: "si" });
assert.equal(empCustom.navReportes, true);
assert.equal(empCustom.cajaChicaVer, true); // default, "si" no es booleano

// --- Admin: todo true salvo lo configurable ---
const admin = resolvePermisos("ADMIN", null);
assert.ok(PERMISO_KEYS.every((k) => admin[k]));
const adminSinFinanzas = resolvePermisos("ADMIN", { navReportes: false, cajaChicaEditar: false });
assert.equal(adminSinFinanzas.navReportes, false);
assert.equal(adminSinFinanzas.cajaChicaEditar, true); // no configurable en admin

// --- Finanzas por permiso, no por email ---
assert.equal(puedeVerFinanzas({ role: "ADMIN", permisos: admin }), true);
assert.equal(puedeVerFinanzas({ role: "ADMIN", permisos: adminSinFinanzas }), false);
assert.equal(puedeVerFinanzas({ role: "EMPLEADO", permisos: emp }), false);
assert.equal(puedeVerFinanzas(null), false);

// --- Secciones y rutas ---
assert.equal(seccionDeRuta("/usuarios"), "usuarios");
assert.equal(seccionDeRuta("/proveedores/x"), "proveedores");
assert.equal(seccionDeRuta("/eventos/nuevo"), "soloAdmin");
assert.equal(seccionDeRuta("/eventos/abc/editar"), "soloAdmin");
assert.equal(seccionDeRuta("/eventos/abc"), null);
assert.equal(seccionDeRuta("/reportes-x"), null);
assert.equal(seccionDeRuta("/finanzas"), "finanzas");
const empUtileros = { role: "EMPLEADO", permisos: { ...emp, navUtilerosCatalogo: true } };
assert.equal(puedeVerSeccion(empUtileros, "utileros"), true);
assert.equal(puedeVerSeccion(empUtileros, "usuarios"), false);
assert.deepEqual(seccionesVisibles(undefined).usuarios, false);
assert.equal(seccionesVisibles({ role: "ADMIN", permisos: admin }).usuarios, true);

// --- Edición de movimientos ---
const base = {
  monto: 100,
  metodoPago: "TRANSF_USD",
  tipoCambio: 1200,
  fecha: new Date("2026-01-10T12:00:00Z"),
  concepto: null,
  numeroFactura: "A-1",
};
// Pasar a efectivo ARS limpia TC y factura si el body no los menciona.
let r = validarEdicionMovimiento({ metodoPago: "EFECTIVO_ARS" }, base, { admiteFactura: true });
assert.equal(r.cambios.tipoCambio, null);
assert.equal(r.cambios.numeroFactura, null);
// Mandarlos explícitamente cuando no corresponden es un 400.
assert.throws(
  () => validarEdicionMovimiento({ metodoPago: "EFECTIVO_ARS", tipoCambio: "1300" }, base, { admiteFactura: true }),
  (e: unknown) => e instanceof ErrorNegocio && e.status === 400
);
assert.throws(
  () => validarEdicionMovimiento({ monto: "-5" }, base, { admiteFactura: true }),
  (e: unknown) => e instanceof ErrorNegocio && e.status === 400
);
assert.throws(() => validarEdicionMovimiento({ monto: "1.234" }, base, { admiteFactura: true }));
r = validarEdicionMovimiento({ monto: "150.5" }, base, { admiteFactura: true });
assert.equal(r.cambios.monto, 150.5);
assert.equal(r.final.tipoCambio, 1200);

// --- Utileros: siempre ARS ---
assert.deepEqual(metodosPagoUtilero({ montoTransferencia: 10, montoEfectivo: null }), {
  metodoTransferencia: "TRANSF_ARS",
  metodoEfectivo: null,
});
assert.ok(TAREAS_UTILERO.has("DESARME_DEPO"));
assert.equal(TAREAS_UTILERO.has("CUALQUIERA"), false);

// --- Redondeo HALF_UP a centavos, sin aritmética binaria ---
assert.equal(decimalMonto(0.1).add(decimalMonto(0.2)).toFixed(2), "0.30");
assert.equal(decimalMonto(1.005).toFixed(2), "1.01");
assert.equal(decimalMonto(2.5).mul("3").toFixed(2), "7.50");

console.log("check-backend: OK");
