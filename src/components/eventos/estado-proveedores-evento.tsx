import { SectionHeading } from "@/components/layout/section-heading";
import { ActionMenu } from "@/components/ui/action-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Vencimiento } from "@/components/dashboard/agenda-proveedores";
import { decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { fechaArgentina } from "@/lib/fechas";
import type { AgendaEvento } from "@/lib/agenda-proveedores";

function montoProveedor(valor: string, moneda: "ARS" | "USD") {
  const monto = decimalEvento(valor);
  return <span className={monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
    {monto.isZero() ? "—" : importeEvento(valor, moneda)}
  </span>;
}

export function EstadoProveedoresEvento({ agenda, enPagos = false, puedeEditar = false, puedePagar = false }: {
  agenda: AgendaEvento;
  enPagos?: boolean;
  puedeEditar?: boolean;
  puedePagar?: boolean;
}) {
  const mostrarAcciones = enPagos && puedePagar;
  const totales = agenda.totales.filter(t => [t.acordado, t.pagado, t.pendiente].some(n => n !== "0.00"));

  return (
    <section aria-label="Pagos a proveedores" className="min-w-0 space-y-3">
      <SectionHeading title="Pagos a proveedores" description="Importe acordado y pagos imputados a cada cotización."
        actions={!enPagos && <Button variant="secondary" href={"/eventos/" + agenda.id + "?s=pagos"}>Abrir pagos</Button>} />
      {agenda.saldos.length === 0 && totales.length === 0 ? (
        <div className="table-wrap"><EmptyState compact title="Todavía no hay cotizaciones para este evento" /></div>
      ) : (
        <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Cotizaciones y pagos a proveedores">
          <table className="table table-compact table-stack">
            <thead><tr>
              <th scope="col">Proveedor / rubro</th><th scope="col">Concepto</th><th scope="col">Fecha límite</th>
              <th scope="col" className="num">Acordado</th><th scope="col" className="num">Pagado</th><th scope="col" className="num">Saldo</th>
              {mostrarAcciones && <th scope="col"><span className="sr-only">Acciones</span></th>}
            </tr></thead>
            <tbody>
            {agenda.saldos.length === 0 && <tr>
              <td data-primary colSpan={mostrarAcciones ? 7 : 6}>
                <EmptyState compact title="Todavía no hay cotizaciones para este evento" />
              </td>
            </tr>}
            {agenda.saldos.map(c => {
              const datosProveedor = [c.razonSocial, c.rubro].filter(Boolean).join(" · ");
              return (
                <tr key={c.id} id={enPagos ? "cotizacion-" + c.id : undefined} className="scroll-mt-16">
                  <td data-primary>
                    <span className="cell-main cell-truncate" title={c.proveedor}>{c.proveedor}</span>
                    <span className="cell-sub cell-truncate" title={datosProveedor}>{datosProveedor || "—"}</span>
                  </td>
                  <td data-label="Concepto"><span className={c.concepto ? "cell-truncate" : "cell-muted"} title={c.concepto ?? undefined}>{c.concepto || "—"}</span></td>
                  <td data-label="Fecha límite" className="tabular-nums">
                    {enPagos && puedeEditar
                      ? <Vencimiento key={c.id + "-" + c.vencimiento} saldo={c} puedeEditar />
                      : <span className={!c.vencimiento ? "cell-muted" : c.dias !== null && c.dias < 0 && c.pendiente !== "0.00" ? "text-rose-700" : undefined}>
                        {c.vencimiento ? fechaArgentina(new Date(c.vencimiento)).split("-").reverse().join("/") : "—"}
                      </span>}
                  </td>
                  <td className="num" data-label="Acordado">{montoProveedor(c.acordado, c.moneda)}</td>
                  <td className="num" data-label="Pagado">
                    <div>
                      {montoProveedor(c.pagado, c.moneda)}
                      {decimalEvento(c.acordado).gt(0) && (
                        <progress aria-label={"Progreso de pago de " + c.proveedor} max={100}
                          value={c.avance}
                          className="mt-1 ml-auto block h-1 w-16 appearance-none [&::-webkit-progress-bar]:bg-neutral-200 [&::-webkit-progress-value]:bg-neutral-600 [&::-moz-progress-bar]:bg-neutral-600" />
                      )}
                    </div>
                  </td>
                  <td className="num font-semibold" data-label="Saldo">
                    <div>
                      <span className={c.pendiente !== "0.00" ? "text-amber-800" : undefined}>{montoProveedor(c.pendiente, c.moneda)}</span>
                      {c.excedente !== "0.00" && <span className="cell-sub">Excedente {montoProveedor(c.excedente, c.moneda)}</span>}
                    </div>
                  </td>
                  {mostrarAcciones && <td className="cell-actions">
                    {c.pendiente !== "0.00" && <ActionMenu label={"Acciones de " + c.proveedor} triggerClassName="icon-btn icon-btn-md"
                      items={[{ label: "Registrar pago", href: "/eventos/" + agenda.id + "?s=pagos&compromiso=" + c.id + "#registrar-movimiento" }]} />}
                  </td>}
                </tr>
              );
            })}
            </tbody>
            {totales.length > 0 && <tfoot>{totales.map(t => (
              <tr key={t.moneda}>
                <th scope="row" colSpan={3}>Total {t.moneda}</th>
                <td className="num" data-label="Acordado">{montoProveedor(t.acordado, t.moneda)}</td>
                <td className="num" data-label="Pagos realizados">
                  <div>
                    {montoProveedor(t.pagado, t.moneda)}
                    {t.sinImputar !== "0.00" && <span className="cell-sub">Sin imputar {montoProveedor(t.sinImputar, t.moneda)}</span>}
                  </div>
                </td>
                <td className="num" data-label="Saldo pendiente">
                  <div>
                    {montoProveedor(t.pendiente, t.moneda)}
                    {t.excedente !== "0.00" && <span className="cell-sub">Excedente imputado {montoProveedor(t.excedente, t.moneda)}</span>}
                  </div>
                </td>
                {mostrarAcciones && <td />}
              </tr>
            ))}</tfoot>}
          </table>
        </div>
      )}
      {agenda.sinMoneda > 0 && <p className="text-sm text-amber-800">Hay {agenda.sinMoneda} {agenda.sinMoneda === 1 ? "registro excluido" : "registros excluidos"} por forma de pago inválida.</p>}
      {totales.some(t => t.sinImputar !== "0.00") && <p className="text-xs text-neutral-500">El saldo se calcula con los pagos imputados a cada cotización.</p>}
    </section>
  );
}
