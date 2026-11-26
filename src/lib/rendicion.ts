import { cajaSentidoEsEgreso } from "./caja-chica-pesos";
import {
  restarImportesArsSeguro,
  sumarImportesArsSeguro,
  sumarMovimientosEnArs,
} from "./cartera-eventos";

/**
 * Rendición de eventos: la planilla "Costo de ventas" del cierre anual,
 * calculada desde los movimientos.
 *
 * Filas = rubros de costo (+ utileros y caja chica); columnas = eventos.
 * Todo se expresa en ARS con el TC de cada evento. Un evento con movimientos
 * USD sin TC se muestra, pero NO entra en la columna Total: sumarle un
 * resultado parcial falsearía el cierre.
 */

export type MovRendicion = {
  eventoId: string;
  monto: number;
  metodoPago: string;
  /** TC del día del movimiento; null = usa el de respaldo del evento. */
  tipoCambio?: number | null;
};

export type DatosRendicion = {
  eventos: Array<{
    id: string;
    nombre: string;
    cliente: string;
    fecha: Date;
    estado: string;
    presupuestoTotal: number | null;
    tipoCambioUsd: number | null;
  }>;
  ingresos: MovRendicion[];
  pagos: Array<MovRendicion & { rubroId: string; rubroNombre: string }>;
  utileros: Array<{ eventoId: string; monto: number }>;
  caja: Array<MovRendicion & { sentido: string | null }>;
};

export type EventoRendicion = {
  id: string;
  nombre: string;
  cliente: string;
  fecha: string;
  estado: string;
  tipoCambioUsd: number | null;
  /** Movimientos USD sin TC: si es > 0 el evento queda fuera del Total. */
  movimientosUsdSinTc: number;
  presupuesto: number;
  cobrado: number;
  /** rubroId → costo ARS. Solo rubros con movimientos. */
  costoPorRubro: Record<string, number>;
  proveedores: number;
  utileros: number;
  cajaChica: number;
  costoTotal: number;
  resultado: number;
  resultadoPresupuestado: number;
  /** Resultado / cobrado. null si no hay cobros. */
  margen: number | null;
};

export type AgregadoRendicion = Omit<
  EventoRendicion,
  "id" | "nombre" | "cliente" | "fecha" | "estado" | "tipoCambioUsd" | "movimientosUsdSinTc"
> & {
  eventosIncluidos: number;
  /** Eventos del grupo que quedaron afuera por USD sin tipo de cambio. */
  eventosExcluidos: number;
};

export type Rendicion = {
  rubros: Array<{ id: string; nombre: string; total: number }>;
  eventos: EventoRendicion[];
  total: AgregadoRendicion;
  /** Enero..diciembre, por mes de la FECHA DEL EVENTO. */
  meses: Array<AgregadoRendicion & { mes: number }>;
};

/**
 * Suma un grupo de eventos (el año o un mes). Solo entran los que tienen
 * todo convertido a pesos; el resto se cuenta en eventosExcluidos.
 */
function agregar(lista: EventoRendicion[], rubroIds: string[]): AgregadoRendicion {
  const completos = lista.filter((e) => e.movimientosUsdSinTc === 0);
  const sumar = (f: (e: EventoRendicion) => number) => sumarImportesArsSeguro(completos.map(f));
  const costoPorRubro: Record<string, number> = {};
  for (const id of rubroIds) costoPorRubro[id] = sumar((e) => e.costoPorRubro[id] ?? 0);
  const cobrado = sumar((e) => e.cobrado);
  const costoTotal = sumar((e) => e.costoTotal);
  const presupuesto = sumar((e) => e.presupuesto);
  const resultado = restarImportesArsSeguro(cobrado, costoTotal);
  return {
    presupuesto,
    cobrado,
    costoPorRubro,
    proveedores: sumar((e) => e.proveedores),
    utileros: sumar((e) => e.utileros),
    cajaChica: sumar((e) => e.cajaChica),
    costoTotal,
    resultado,
    resultadoPresupuestado: restarImportesArsSeguro(presupuesto, costoTotal),
    margen: cobrado > 0 ? resultado / cobrado : null,
    eventosIncluidos: completos.length,
    eventosExcluidos: lista.length - completos.length,
  };
}

function agrupar<T extends { eventoId: string }>(filas: T[]) {
  const mapa = new Map<string, T[]>();
  for (const f of filas) {
    const g = mapa.get(f.eventoId) ?? [];
    g.push(f);
    mapa.set(f.eventoId, g);
  }
  return mapa;
}

export function construirRendicion(datos: DatosRendicion): Rendicion {
  const ingresosPorEvento = agrupar(datos.ingresos);
  const pagosPorEvento = agrupar(datos.pagos);
  const utilerosPorEvento = agrupar(datos.utileros);
  const cajaPorEvento = agrupar(datos.caja);
  const nombresRubro = new Map<string, string>();

  const eventos: EventoRendicion[] = datos.eventos
    .slice()
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((e) => {
      const tc = e.tipoCambioUsd;
      const cobro = sumarMovimientosEnArs(ingresosPorEvento.get(e.id) ?? [], tc);

      let sinTc = cobro.movimientosUsdSinTipoCambio;
      const pagosPorRubro = new Map<string, MovRendicion[]>();
      for (const p of pagosPorEvento.get(e.id) ?? []) {
        nombresRubro.set(p.rubroId, p.rubroNombre);
        const g = pagosPorRubro.get(p.rubroId) ?? [];
        g.push(p);
        pagosPorRubro.set(p.rubroId, g);
      }
      const costoPorRubro: Record<string, number> = {};
      for (const [rubroId, filas] of pagosPorRubro) {
        const r = sumarMovimientosEnArs(filas, tc);
        sinTc += r.movimientosUsdSinTipoCambio;
        costoPorRubro[rubroId] = r.totalArs;
      }
      const proveedores = sumarImportesArsSeguro(Object.values(costoPorRubro));

      const caja = sumarMovimientosEnArs(
        (cajaPorEvento.get(e.id) ?? []).filter((c) => cajaSentidoEsEgreso(c.sentido)),
        tc
      );
      sinTc += caja.movimientosUsdSinTipoCambio;

      const utileros = sumarImportesArsSeguro((utilerosPorEvento.get(e.id) ?? []).map((u) => u.monto));
      const costoTotal = sumarImportesArsSeguro([proveedores, utileros, caja.totalArs]);
      const presupuesto = sumarImportesArsSeguro([e.presupuestoTotal ?? 0]);
      const resultado = restarImportesArsSeguro(cobro.totalArs, costoTotal);

      return {
        id: e.id,
        nombre: e.nombre,
        cliente: e.cliente,
        fecha: e.fecha.toISOString(),
        estado: e.estado,
        tipoCambioUsd: tc,
        movimientosUsdSinTc: sinTc,
        presupuesto,
        cobrado: cobro.totalArs,
        costoPorRubro,
        proveedores,
        utileros,
        cajaChica: caja.totalArs,
        costoTotal,
        resultado,
        resultadoPresupuestado: restarImportesArsSeguro(presupuesto, costoTotal),
        margen: cobro.totalArs > 0 ? resultado / cobro.totalArs : null,
      };
    });

  const ids = Array.from(nombresRubro.keys());
  const total = agregar(eventos, ids);

  const rubros = Array.from(nombresRubro, ([id, nombre]) => ({
    id,
    nombre,
    total: total.costoPorRubro[id] ?? 0,
  })).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));

  const meses = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    ...agregar(
      eventos.filter((e) => new Date(e.fecha).getUTCMonth() === i),
      ids
    ),
  }));

  return { rubros, eventos, total, meses };
}
