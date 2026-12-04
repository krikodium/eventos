import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { SectionHeading } from "@/components/layout/section-heading";
import { Badge } from "@/components/ui/estado-badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { fechaArgentina } from "@/lib/fechas";
import type { PresupuestoVigente } from "@/lib/presupuestos/vigente";

/**
 * Cabecera financiera del evento: las tres cifras que importan y una barra de
 * avance de cobro. Reemplaza a la fila de 5 tarjetas iguales, donde todas
 * pesaban lo mismo y no se leía cuál era la importante.
 */

const money = (v: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(v);

export function CabeceraFinanciera({
  presupuesto,
  cobrado,
  egresos,
  balance,
  movimientosUsdSinTc = 0,
}: {
  presupuesto: number;
  cobrado: number;
  egresos: number;
  balance: number;
  /** Movimientos USD que no entran en los totales por falta de tipo de cambio. */
  movimientosUsdSinTc?: number;
}) {
  const porCobrar = decimalEvento(presupuesto).sub(decimalEvento(cobrado));
  const avance = presupuesto > 0 ? Math.max(0, Math.min(100, decimalEvento(cobrado).div(decimalEvento(presupuesto)).mul(100).toNumber())) : null;

  return (
    <section className="surface mb-6">
      {movimientosUsdSinTc > 0 && (
        <p className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-[13px] text-amber-900">
          {movimientosUsdSinTc} movimiento{movimientosUsdSinTc === 1 ? "" : "s"} en USD no{" "}
          {movimientosUsdSinTc === 1 ? "entra" : "entran"} en estos totales porque no tiene tipo de
          cambio. Cargalo en el pago o definí un TC de respaldo del evento.
        </p>
      )}
      <div className="grid divide-y divide-neutral-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
            Cobrado
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {money(cobrado)}
          </p>
          {presupuesto > 0 && (
            <>
              <div className="mt-3 h-1.5 w-full overflow-hidden bg-neutral-100">
                <div
                  className={`h-full ${
                    avance === 100 ? "bg-emerald-600" : "bg-neutral-600"
                  }`}
                  style={{ width: `${avance ?? 0}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                <span className="text-neutral-500">
                  {avance?.toFixed(0)}% de {money(presupuesto)}
                </span>
                {porCobrar.gt(0) && (
                  <span className="text-neutral-500">
                    resta{" "}
                    <strong className="font-semibold tabular-nums text-amber-700">
                      {importeEvento(porCobrar, "ARS")}
                    </strong>
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
            Egresos
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-neutral-900">
            {money(egresos)}
          </p>
          <p className="mt-2 text-xs text-neutral-500">Proveedores, utileros y caja chica</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
            Balance
          </p>
          <p
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              balance >= 0 ? "text-neutral-900" : "text-rose-600"
            }`}
          >
            {money(balance)}
          </p>
          <p className="mt-2 text-xs text-neutral-500">Cobrado menos egresos</p>
        </div>
      </div>
    </section>
  );
}

type PresupuestoLink = {
  id: string;
  totalArs: Prisma.Decimal;
  totalUsd: Prisma.Decimal;
  presupuestoNro: string | null;
  createdAt: Date;
};

export function PresupuestosDelEvento({
  presupuestos, vigente, eventoId,
}: {
  presupuestos: PresupuestoLink[];
  vigente: PresupuestoVigente | null;
  eventoId: string;
}) {
  return (
    <section className="min-w-0">
      <SectionHeading title="Presupuestos" className="mb-3"
        actions={<Button href={"/presupuestos/nuevo?eventoId=" + eventoId} variant="secondary">Nuevo presupuesto</Button>} />
      <div className="surface">
        {presupuestos.length === 0 ? <EmptyState compact title="Este evento todavía no tiene presupuestos" /> : (
          <ul className="divide-y divide-neutral-100">
            {presupuestos.map(p => {
              const actual = vigente?.id === p.id;
              const ars = actual ? decimalEvento(vigente.totales.ARS) : p.totalArs;
              const usd = actual ? decimalEvento(vigente.totales.USD) : p.totalUsd;
              return (
                <li key={p.id}>
                  <Link href={"/presupuestos/" + p.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 hover:bg-neutral-50 sm:px-5">
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{p.presupuestoNro ? "Nº " + p.presupuestoNro : "Sin numerar"}</span>
                      {actual && <span className="ml-2"><Badge>Vigente</Badge></span>}
                      <span className="mt-0.5 block text-xs text-neutral-500">{fechaArgentina(p.createdAt).split("-").reverse().join("/")}</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">
                      {actual && vigente.pendienteConversion ? "Pendiente de conversión" : <>
                        {(!ars.isZero() || usd.isZero()) && <span className="block">{importeEvento(ars, "ARS")} ARS</span>}
                        {!usd.isZero() && <span className="block">{importeEvento(usd, "USD")}</span>}
                      </>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
