"use client";

import { useMemo, useState } from "react";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { Field } from "@/components/ui/field";
import { KpiBand } from "@/components/ui/kpi-band";
import { ESTADO_EVENTO, TIPO_EVENTO } from "@/lib/estados";
import { fechaArgentina } from "@/lib/fechas";
import {
  avanceCobranza, filtrarCartera, resumenCobranza,
  type EventoCartera, type FiltrosCartera,
} from "@/lib/cartera-eventos";
import { ImportesPorMoneda, importeConMoneda } from "./importes-por-moneda";

const inicial: FiltrosCartera = {
  busqueda: "", estado: "todos", tipo: "todos", cobranza: "todos", periodo: "todos", orden: "fecha", monedaOrden: "ARS",
};

const fechaFmt = new Intl.DateTimeFormat("es-AR", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

function DetalleMonetario({ evento }: { evento: EventoCartera }) {
  const c = evento.cobranza;
  const costos = [
    { label: "Proveedores", valor: evento.proveedores },
    { label: "Utileros", valor: evento.utileros },
    { label: "Caja chica", valor: evento.cajaChica },
  ];
  const avance = c && (["ARS", "USD"] as const).flatMap(moneda => {
    const valor = avanceCobranza(c.presupuesto?.[moneda], c.porCobrar?.[moneda]);
    return valor === null ? [] : [`${moneda} ${valor.toFixed(0)}%`];
  });

  return (
    <div className="space-y-4 border-t border-border-subtle px-4 py-4 sm:px-5">
      {evento.movimientosUsdSinTipoCambio > 0 && (
        <Alert tone="warning" title="Resultado pendiente">
          Hay {evento.movimientosUsdSinTipoCambio} movimientos en USD sin tipo de cambio.
        </Alert>
      )}
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        {c && <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">Cobranza por moneda</h3>
          <dl className="divide-y divide-border-subtle border-t border-border-subtle text-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2 py-2">
              <dt className="text-neutral-600">Presupuesto vigente</dt>
              <dd className="text-right">{c.presupuesto
                ? <ImportesPorMoneda importes={c.presupuesto} />
                : c.pendienteConversion ? "Pendiente de conversión" : "Sin presupuesto"}</dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2 py-2">
              <dt className="text-neutral-600">Cobrado</dt>
              <dd className="text-right"><ImportesPorMoneda importes={c.cobrado} /></dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2 py-2">
              <dt className="text-neutral-600">Por cobrar</dt>
              <dd className="text-right font-semibold">{c.porCobrar
                ? <ImportesPorMoneda importes={c.porCobrar} /> : "—"}</dd>
            </div>
          </dl>
          {avance && avance.length > 0 && <p className="pt-1 text-xs text-neutral-600">Avance de cobro · {avance.join(" · ")}</p>}
        </div>}
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">Flujo en ARS</h3>
          <dl className="divide-y divide-border-subtle border-t border-border-subtle text-sm">
            <div className="flex flex-wrap justify-between gap-x-2 py-2">
              <dt className="text-neutral-600">Ingresos cobrados</dt>
              <dd className="tabular-nums">{importeConMoneda(evento.cobrado, "ARS")}</dd>
            </div>
            {costos.map(({ label, valor }) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-2 py-2">
                <dt className="text-neutral-600">{label}</dt>
                <dd className="tabular-nums">{importeConMoneda(valor, "ARS")}</dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-x-2 py-2 font-semibold">
              <dt>Resultado</dt>
              <dd className={evento.resultado !== null && evento.resultado < 0 ? "text-rose-700" : undefined}>
                {evento.resultado === null ? "Pendiente de TC" : importeConMoneda(evento.resultado, "ARS")}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <Button href={`/eventos/${evento.id}`} variant="secondary">Abrir evento</Button>
    </div>
  );
}

function FilaEvento({ evento }: { evento: EventoCartera }) {
  const [abierto, setAbierto] = useState(false);
  const fecha = fechaArgentina(new Date(evento.fecha));

  return (
    <li>
      <Button variant="ghost" onClick={() => setAbierto(valor => !valor)} aria-expanded={abierto}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 whitespace-normal px-4 py-3 text-left focus-visible:-outline-offset-2 sm:px-5">
        <span className="grid min-w-0 items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1.5fr)_auto_minmax(0,1fr)_auto]">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-neutral-950 [overflow-wrap:anywhere]">{evento.nombre}</span>
            <span className="block text-xs font-normal text-neutral-600 [overflow-wrap:anywhere]">{evento.cliente}</span>
          </span>
          <time dateTime={fecha} className="text-xs font-normal tabular-nums text-neutral-600">{fechaFmt.format(new Date(fecha))}</time>
          <span className="min-w-0 text-xs text-neutral-700">
            {evento.cobranza?.porCobrar && <>
              <span className="block font-normal text-neutral-600">Por cobrar</span>
              <ImportesPorMoneda importes={evento.cobranza.porCobrar} />
            </>}
            {evento.cobranza?.pendienteConversion && <span className="block text-amber-800">Presupuesto pendiente</span>}
            {evento.cobranza?.cobroOtraMoneda && <span className="block text-amber-800">Cobros en otra moneda</span>}
            {evento.cobranza?.heredado && <span className="block font-normal text-neutral-600">Total cargado a mano</span>}
            {evento.movimientosUsdSinTipoCambio > 0 && <span className="block text-amber-800">Falta tipo de cambio</span>}
          </span>
          <span><EstadoEventoBadge estado={evento.estado} /></span>
        </span>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={`size-4 text-neutral-600 ${abierto ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </Button>
      {abierto && <DetalleMonetario evento={evento} />}
    </li>
  );
}

export function CarteraEventos({ eventos, verMontosPresupuesto, referencia }: {
  eventos: EventoCartera[];
  verMontosPresupuesto: boolean;
  referencia: string;
}) {
  const [filtros, setFiltros] = useState(inicial);
  const [orden, setOrden] = useState("fecha");
  const filtrados = useMemo(() => filtrarCartera(eventos, filtros, new Date(referencia)), [eventos, filtros, referencia]);
  const cobranza = useMemo(() => verMontosPresupuesto ? resumenCobranza(filtrados) : null, [filtrados, verMontosPresupuesto]);
  const hayFiltro = Object.keys(inicial).some(clave => filtros[clave as keyof FiltrosCartera] !== inicial[clave as keyof FiltrosCartera]);

  function cambiarFiltro<K extends keyof FiltrosCartera>(campo: K, valor: FiltrosCartera[K]) {
    setFiltros(actuales => ({ ...actuales, [campo]: valor }));
  }

  function cambiarOrden(valor: string) {
    const [criterio, moneda] = valor.split("-");
    setOrden(valor);
    setFiltros(actuales => ({
      ...actuales,
      orden: criterio === "porCobrar" || criterio === "avance" ? criterio : "fecha",
      monedaOrden: moneda === "USD" ? "USD" : "ARS",
    }));
  }

  function limpiar() {
    setFiltros(inicial);
    setOrden("fecha");
  }

  return (
    <section className="min-w-0 space-y-3">
      <SectionHeading title="Cartera de eventos" actions={hayFiltro && (
        <Button variant="ghost" onClick={limpiar}>Limpiar filtros</Button>
      )} />
      {cobranza && <KpiBand label="Totales de la cartera filtrada" items={[
        { label: "Presupuesto vigente", value: <ImportesPorMoneda importes={cobranza.presupuesto} /> },
        { label: "Cobrado por moneda", value: <ImportesPorMoneda importes={cobranza.cobrado} /> },
        { label: "Por cobrar", value: <ImportesPorMoneda importes={cobranza.porCobrar} /> },
        { label: "Eventos", value: filtrados.length, hint: hayFiltro ? `de ${eventos.length} en total` : undefined },
      ]} />}
      {cobranza && cobranza.presupuestosPendientes > 0 && (
        <Alert tone="warning">Hay {cobranza.presupuestosPendientes} presupuestos pendientes de conversión fuera de los saldos por cobrar.</Alert>
      )}
      {cobranza && cobranza.cobrosOtraMoneda > 0 && (
        <Alert tone="warning">Hay {cobranza.cobrosOtraMoneda} eventos con cobros en una moneda que su presupuesto no tiene. Quedan fuera del saldo por cobrar hasta revisarlos.</Alert>
      )}
      <div className="grid grid-cols-2 gap-3 pb-2 lg:grid-cols-3">
        <Field label="Buscar" className="col-span-2 lg:col-span-1">
          <input type="search" value={filtros.busqueda} placeholder="Evento, cliente u organizadora" onChange={e => cambiarFiltro("busqueda", e.target.value)} />
        </Field>
        <Field label="Fecha">
          <select value={filtros.periodo} onChange={e => cambiarFiltro("periodo", e.target.value as FiltrosCartera["periodo"])}>
            <option value="todos">Todas</option><option value="mes">Este mes</option>
            <option value="proximos">Próximos</option><option value="pasados">Pasados</option>
          </select>
        </Field>
        <Field label="Estado">
          <select value={filtros.estado} onChange={e => cambiarFiltro("estado", e.target.value)}>
            <option value="todos">Todos</option>
            {Object.entries(ESTADO_EVENTO).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <Field label="Tipo">
          <select value={filtros.tipo} onChange={e => cambiarFiltro("tipo", e.target.value)}>
            <option value="todos">Todos</option>
            {Object.entries(TIPO_EVENTO).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        {verMontosPresupuesto && <Field label="Cobranza">
          <select value={filtros.cobranza} onChange={e => cambiarFiltro("cobranza", e.target.value as FiltrosCartera["cobranza"])}>
            <option value="todos">Todas</option><option value="saldo">Con saldo</option>
            <option value="saldados">Saldados</option><option value="sin-presupuesto">Sin presupuesto</option>
          </select>
        </Field>}
        {verMontosPresupuesto && <Field label="Ordenar por">
          <select value={orden} onChange={e => cambiarOrden(e.target.value)}>
            <option value="fecha">Más recientes</option>
            <option value="porCobrar-ARS">Mayor saldo en ARS</option><option value="porCobrar-USD">Mayor saldo en USD</option>
            <option value="avance-ARS">Menor avance en ARS</option><option value="avance-USD">Menor avance en USD</option>
          </select>
        </Field>}
      </div>
      <div className="surface">
        {filtrados.length > 0 ? (
          <ul className="divide-y divide-border-subtle">
            {filtrados.map(evento => <FilaEvento key={evento.id} evento={evento} />)}
          </ul>
        ) : <EmptyState compact title={eventos.length === 0 ? "Todavía no hay eventos" : "Ningún evento coincide"}
          actions={hayFiltro && <Button variant="secondary" onClick={limpiar}>Limpiar filtros</Button>} />}
      </div>
    </section>
  );
}
