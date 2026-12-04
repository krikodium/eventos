import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Vencimiento } from "@/components/dashboard/agenda-proveedores";
import { importeEvento } from "@/lib/detalle-evento";
import type { AgendaEvento } from "@/lib/agenda-proveedores";

export function EstadoProveedoresEvento({ agenda, enPagos = false, puedeEditar = false, puedePagar = false }: {
  agenda: AgendaEvento;
  enPagos?: boolean;
  puedeEditar?: boolean;
  puedePagar?: boolean;
}) {
  return (
    <section aria-labelledby="titulo-pagos-proveedor" className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="titulo-pagos-proveedor" className="text-lg font-semibold text-neutral-950">Pagos a proveedores</h2>
          <p className="mt-1 text-sm text-neutral-500">Importe acordado y pagos imputados a cada cotización.</p>
        </div>
        {!enPagos && <Button variant="secondary" href={"/eventos/" + agenda.id + "?s=pagos"}>Abrir pagos</Button>}
      </header>
      {agenda.saldos.length === 0 ? <div className="surface"><EmptyState compact title="Todavía no hay cotizaciones para este evento" /></div> : (
        <div className="table-wrap" tabIndex={0} aria-label="Cotizaciones y pagos a proveedores">
          <table className="table min-w-[730px]" aria-label="Cotizaciones y pagos a proveedores">
            <thead><tr>
              <th scope="col">Proveedor</th><th scope="col">Concepto / rubro</th><th scope="col">Fecha límite</th>
              <th scope="col" className="text-right">Acordado</th><th scope="col" className="text-right">Pagado</th><th scope="col" className="text-right">Saldo</th>
              {enPagos && puedePagar && <th scope="col"><span className="sr-only">Acciones</span></th>}
            </tr></thead>
            <tbody>{agenda.saldos.map(c => (
              <tr key={c.id} id={enPagos ? `cotizacion-${c.id}` : undefined}>
                <td><span className="block font-medium text-neutral-900">{c.proveedor}</span>{c.razonSocial && <span className="block text-xs text-neutral-500">{c.razonSocial}</span>}</td>
                <td>{c.concepto || c.rubro}{c.concepto && <span className="block text-xs text-neutral-500">{c.rubro}</span>}</td>
                <td className="whitespace-nowrap">
                  {enPagos && puedeEditar
                    ? <Vencimiento key={`${c.id}-${c.vencimiento}`} saldo={c} puedeEditar />
                    : <span className={c.dias !== null && c.dias < 0 && c.pendiente !== "0.00" ? "text-rose-700" : undefined}>{c.vencimiento?.split("-").reverse().join("/") ?? "Sin fecha"}</span>}
                </td>
                <td className="whitespace-nowrap text-right tabular-nums">{importeEvento(c.acordado, c.moneda)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{importeEvento(c.pagado, c.moneda)}</td>
                <td className="whitespace-nowrap text-right font-semibold tabular-nums">
                  <span className={c.pendiente !== "0.00" ? "text-amber-800" : "text-neutral-900"}>{importeEvento(c.pendiente, c.moneda)}</span>
                  {c.excedente !== "0.00" && <span className="block text-xs font-normal text-neutral-500">Excedente {importeEvento(c.excedente, c.moneda)}</span>}
                </td>
                {enPagos && puedePagar && <td className="whitespace-nowrap text-right">
                  {c.pendiente !== "0.00" && <Link href={`/eventos/${agenda.id}?s=pagos&compromiso=${c.id}#registrar-movimiento`} className="font-medium text-accent-700 hover:underline">Registrar pago</Link>}
                </td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {agenda.sinMoneda > 0 && <p className="text-sm text-amber-800">Hay {agenda.sinMoneda} {agenda.sinMoneda === 1 ? "registro excluido" : "registros excluidos"} por forma de pago inválida.</p>}
      {agenda.totales.filter(t => [t.acordado, t.pagado, t.pendiente].some(n => n !== "0.00")).map(t => (
        <div key={t.moneda} className="surface px-4 py-3 text-sm">
          <dl className="flex flex-wrap gap-x-7 gap-y-2">
            <div><dt className="text-xs text-neutral-500">Acordado {t.moneda}</dt><dd className="font-semibold tabular-nums">{importeEvento(t.acordado, t.moneda)}</dd></div>
            <div><dt className="text-xs text-neutral-500">Pagos realizados {t.moneda}</dt><dd className="font-semibold tabular-nums">{importeEvento(t.pagado, t.moneda)}</dd></div>
            <div><dt className="text-xs text-neutral-500">Saldo pendiente {t.moneda}</dt><dd className="font-semibold tabular-nums">{importeEvento(t.pendiente, t.moneda)}</dd></div>
            {t.sinImputar !== "0.00" && <div><dt className="text-xs text-neutral-500">Pagos sin imputar</dt><dd className="font-semibold tabular-nums">{importeEvento(t.sinImputar, t.moneda)}</dd></div>}
            {t.excedente !== "0.00" && <div><dt className="text-xs text-neutral-500">Excedente imputado</dt><dd className="font-semibold tabular-nums">{importeEvento(t.excedente, t.moneda)}</dd></div>}
          </dl>
          {t.sinImputar !== "0.00" && <p className="mt-2 text-xs text-neutral-500">El saldo se calcula con los pagos imputados a cada cotización.</p>}
        </div>
      ))}
    </section>
  );
}
