import type { Prisma } from "@prisma/client";

/**
 * Permisos granulares del módulo Eventos.
 *
 * Este archivo es client-safe (solo importa tipos): lo usan la API, el proxy,
 * las páginas y la navbar. La fuente de verdad es el servidor: la UI puede
 * ocultar cosas con estos helpers, pero cada endpoint vuelve a chequear.
 *
 * Los permisos se recalculan en cada request (callback `jwt` de auth.ts), así
 * que un cambio hecho por un admin aplica sin que el usuario vuelva a entrar.
 */
export const PERMISO_KEYS = [
  "navPresupuestos",
  "verMontosPresupuesto",
  "navProveedores",
  "navUtilerosCatalogo",
  "navReportes",
  "eventoVerResumenTarjetas",
  "eventoVerGraficoGastos",
  "eventoVerDetallePresupuestoCobros",
  "eventoVerTabIngresos",
  "eventoEditarTipoCambio",
  "eventoVerFlujoPesos",
  "cajaChicaVer",
  "cajaChicaEditar",
  "cargaCompromisosProveedor",
  "verMovimientosProveedorDetalle",
  "registrarPagosProveedorMovimiento",
  "editarPagosProveedor",
  "eliminarPagosProveedor",
  "planillaUtilerosAgregar",
  "planillaUtilerosEditarTareas",
  "planillaUtilerosEditarDiasArmado",
  "planillaUtilerosVerPagosDetalle",
  "planillaUtilerosRegistrarPagos",
  "planillaUtilerosEliminar",
] as const;

export type EventosPermisoKey = (typeof PERMISO_KEYS)[number];
export type EventosPermisos = Record<EventosPermisoKey, boolean>;

const ALL_TRUE = Object.fromEntries(PERMISO_KEYS.map((k) => [k, true])) as EventosPermisos;

/**
 * Permisos que también se administran en usuarios ADMIN. El resto, para un
 * admin, es siempre true.
 *
 * `navReportes` = Finanzas + Reportes (montos globales de todos los eventos).
 * Reemplaza a la vieja lista de emails de acceso-finanzas.ts. Como antes,
 * no viene con el rol: la API guarda navReportes=false al crear o promover un
 * admin, y otro admin se lo da. (Un admin sin la clave guardada — legado — lo
 * ve en true; la migración se la fija a todos.)
 */
export const PERMISOS_CONFIGURABLES_EN_ADMIN: readonly EventosPermisoKey[] = ["navReportes"];

/** Permisos base de un empleado antes de personalizaciones granulares. */
export const DEFAULT_EMPLEADO: EventosPermisos = {
  // Decisión del usuario: presupuestos y sus montos solo con permiso explícito.
  navPresupuestos: false,
  verMontosPresupuesto: false,
  navProveedores: false,
  navUtilerosCatalogo: false,
  navReportes: false,
  eventoVerResumenTarjetas: true,
  eventoVerGraficoGastos: true,
  eventoVerDetallePresupuestoCobros: false,
  eventoVerTabIngresos: true,
  eventoEditarTipoCambio: false,
  eventoVerFlujoPesos: true,
  cajaChicaVer: true,
  cajaChicaEditar: false,
  cargaCompromisosProveedor: false,
  verMovimientosProveedorDetalle: true,
  registrarPagosProveedorMovimiento: true,
  editarPagosProveedor: false,
  eliminarPagosProveedor: false,
  planillaUtilerosAgregar: false,
  planillaUtilerosEditarTareas: false,
  planillaUtilerosEditarDiasArmado: false,
  planillaUtilerosVerPagosDetalle: true,
  planillaUtilerosRegistrarPagos: false,
  planillaUtilerosEliminar: false,
};

/** Perfil operativo (ej. cotizaciones, caja chica, utileros sin ver finanzas ni presupuestos). */
export const PRESET_OPERATIVO_EVENTOS: EventosPermisos = {
  navPresupuestos: false,
  verMontosPresupuesto: false,
  navProveedores: false,
  navUtilerosCatalogo: false,
  navReportes: false,
  eventoVerResumenTarjetas: false,
  eventoVerGraficoGastos: false,
  eventoVerDetallePresupuestoCobros: false,
  eventoVerTabIngresos: false,
  eventoEditarTipoCambio: false,
  eventoVerFlujoPesos: false,
  cajaChicaVer: true,
  cajaChicaEditar: false,
  cargaCompromisosProveedor: true,
  verMovimientosProveedorDetalle: false,
  registrarPagosProveedorMovimiento: false,
  editarPagosProveedor: false,
  eliminarPagosProveedor: false,
  planillaUtilerosAgregar: true,
  planillaUtilerosEditarTareas: true,
  planillaUtilerosEditarDiasArmado: false,
  planillaUtilerosVerPagosDetalle: false,
  planillaUtilerosRegistrarPagos: false,
  planillaUtilerosEliminar: false,
};

function leerGuardados(stored: Prisma.JsonValue | null | undefined): Partial<EventosPermisos> {
  const out: Partial<EventosPermisos> = {};
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    const o = stored as Record<string, unknown>;
    for (const k of PERMISO_KEYS) {
      if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
    }
  }
  return out;
}

export function resolvePermisos(
  role: string,
  stored: Prisma.JsonValue | null | undefined
): EventosPermisos {
  const guardados = leerGuardados(stored);
  if (role === "ADMIN") {
    const base: EventosPermisos = { ...ALL_TRUE };
    for (const k of PERMISOS_CONFIGURABLES_EN_ADMIN) {
      if (guardados[k] !== undefined) base[k] = guardados[k]!;
    }
    return base;
  }
  return { ...DEFAULT_EMPLEADO, ...guardados };
}

export function permisosLabels(): Record<EventosPermisoKey, string> {
  return {
    navPresupuestos: "Ver menú Presupuestos",
    verMontosPresupuesto: "Presupuestos: ver montos (costos, precios y totales)",
    navProveedores: "Ver sección Proveedores (catálogo, solo lectura)",
    navUtilerosCatalogo: "Ver sección Utileros (catálogo y tarifas, solo lectura)",
    navReportes: "Ver Finanzas y Reportes (montos de todos los eventos)",
    eventoVerResumenTarjetas: "Evento: tarjetas resumen (ingresos/egresos/balance)",
    eventoVerGraficoGastos: "Evento: gráfico de gastos",
    eventoVerDetallePresupuestoCobros: "Evento: detalle presupuesto y cobros al cliente",
    eventoVerTabIngresos: "Evento: pestaña Ingresos",
    eventoEditarTipoCambio: "Evento: editar tipo de cambio USD",
    eventoVerFlujoPesos: "Evento: ver flujo en pesos",
    cajaChicaVer: "Evento: caja chica (ver y cargar)",
    cajaChicaEditar: "Caja chica: corregir y eliminar movimientos",
    cargaCompromisosProveedor: "Proveedores: cargar y corregir cotizaciones / compromisos de pago",
    verMovimientosProveedorDetalle: "Proveedores: ver cada pago registrado (movimientos)",
    registrarPagosProveedorMovimiento: "Proveedores: registrar pagos (movimientos)",
    editarPagosProveedor: "Proveedores: corregir pagos registrados",
    eliminarPagosProveedor: "Proveedores: eliminar registros",
    planillaUtilerosAgregar: "Utileros: agregar filas / tareas al evento",
    planillaUtilerosEditarTareas: "Utileros: editar montos de tareas",
    planillaUtilerosEditarDiasArmado: "Utileros: cambiar días de armado",
    planillaUtilerosVerPagosDetalle: "Utileros: ver anticipo, transferencia y efectivo",
    planillaUtilerosRegistrarPagos: "Utileros: registrar anticipo, transferencia y efectivo",
    planillaUtilerosEliminar: "Utileros: eliminar tareas o sacar un utilero del evento",
  };
}

// ---------------------------------------------------------------------------
// Secciones de la app: qué ve cada usuario en la navbar y qué deja pasar el proxy.
// ---------------------------------------------------------------------------

export type SeccionApp =
  | "presupuestos"
  | "cajaChica"
  | "finanzas"
  | "reportes"
  | "proveedores"
  | "utileros"
  | "usuarios";

type UsuarioConPermisos =
  | { role?: string | null; permisos?: EventosPermisos | null }
  | null
  | undefined;

/** Permisos del usuario de sesión; sin permisos en la sesión, los defaults de su rol. */
export function permisosDe(usuario: UsuarioConPermisos): EventosPermisos | null {
  if (!usuario) return null;
  return usuario.permisos ?? resolvePermisos(String(usuario.role ?? "EMPLEADO"), null);
}

/**
 * Qué secciones puede ver el usuario. Pensado para la navbar (client-safe) y
 * para las páginas server. Usuarios es solo ADMIN: no hay permiso que lo
 * habilite, porque desde ahí se pueden dar todos los demás.
 */
export function seccionesVisibles(usuario: UsuarioConPermisos): Record<SeccionApp, boolean> {
  const p = permisosDe(usuario);
  const isAdmin = usuario?.role === "ADMIN";
  if (!p) {
    return {
      presupuestos: false,
      cajaChica: false,
      finanzas: false,
      reportes: false,
      proveedores: false,
      utileros: false,
      usuarios: false,
    };
  }
  return {
    presupuestos: isAdmin || p.navPresupuestos,
    cajaChica: isAdmin || p.cajaChicaVer,
    finanzas: p.navReportes,
    reportes: p.navReportes,
    proveedores: isAdmin || p.navProveedores,
    utileros: isAdmin || p.navUtilerosCatalogo,
    usuarios: isAdmin,
  };
}

export function puedeVerSeccion(usuario: UsuarioConPermisos, seccion: SeccionApp): boolean {
  return seccionesVisibles(usuario)[seccion];
}

/**
 * Sección que protege una ruta de página. "soloAdmin" = alta/edición de
 * eventos y /admin. null = ruta sin restricción por sección.
 */
export function seccionDeRuta(pathname: string): SeccionApp | "soloAdmin" | null {
  const empieza = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (empieza("/admin")) return "soloAdmin";
  if (pathname === "/eventos/nuevo" || /^\/eventos\/[^/]+\/editar$/.test(pathname)) return "soloAdmin";
  if (empieza("/usuarios")) return "usuarios";
  if (empieza("/proveedores")) return "proveedores";
  if (empieza("/utileros")) return "utileros";
  if (empieza("/presupuestos")) return "presupuestos";
  if (empieza("/caja-chica")) return "cajaChica";
  if (empieza("/finanzas")) return "finanzas";
  if (empieza("/reportes")) return "reportes";
  return null;
}
