import { formatMonto } from "@/lib/montos-input";
import { itemsLegado, planConversion, type CabeceraLegado } from "@/lib/presupuestos/legado";
import { ConvertirLegado } from "./convertir-legado";

const money = (v: number) => formatMonto(v, "ARS", { decimales: true });

/**
 * Presupuesto del generador viejo, en solo lectura, hasta que se convierta.
 * Muestra exactamente lo que se va a crear al convertir (mismo plan).
 */
export function LegadoSoloLectura({ presupuestoId, legado }: { presupuestoId: string; legado: CabeceraLegado }) {
  const items = itemsLegado(legado.items);
  const plan = planConversion(legado);
  const extras = plan.sectores.find((s) => s.nombre === "Honorarios y cargas")?.lineas ?? [];

  return (
    <section className="card overflow-hidden" aria-labelledby="legado-titulo">
      <div className="flex flex-col gap-4 border-b border-amber-100 bg-amber-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="section-eyebrow text-amber-800">Generador viejo · solo lectura</p>
          <h2 id="legado-titulo" className="text-base font-semibold text-neutral-950">
            Este presupuesto todavía no está en sectores
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-neutral-600">
            Se armó con el generador anterior. Convertilo para editarlo, ver totales por moneda, exportar el PDF o crear el
            evento. Los ítems pasan en pesos y quedan con canal de pago “a definir”.
          </p>
        </div>
        <ConvertirLegado presupuestoId={presupuestoId} />
      </div>

      <ul className="divide-y divide-neutral-100">
        {items.map((it, i) => {
          const subtotal = (it.cantidad ?? 0) * (it.precioCliente ?? 0);
          return (
            <li key={i} className="grid grid-cols-2 gap-x-3 gap-y-1 px-5 py-3 text-sm sm:grid-cols-12">
              <p className="col-span-2 break-words font-medium text-neutral-900 sm:col-span-6">
                {it.concepto || "Ítem sin concepto"}
              </p>
              <p className="text-neutral-500 sm:col-span-2 sm:text-right">
                <span className="sm:hidden">Cant. </span>
                {it.cantidad ?? "—"}
              </p>
              <p className="text-right text-neutral-500 sm:col-span-2">
                <span className="sm:hidden">Costo </span>
                {money(it.precioInterno ?? 0)}
              </p>
              <p className="col-span-2 text-right font-semibold tabular-nums text-neutral-900 sm:col-span-2">
                {money(subtotal)}
              </p>
            </li>
          );
        })}
        {extras.map((l) => (
          <li key={l.item} className="flex flex-wrap justify-between gap-2 bg-neutral-50/60 px-5 py-3 text-sm">
            <span className="text-neutral-700">{l.item}</span>
            <span className="tabular-nums text-neutral-700">
              {l.precioUnitario > 0 ? money(l.precioUnitario) : `costo ${money(l.costoUnitario)}`}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-5 py-4">
        <p className="text-sm text-neutral-500">
          {plan.resumen.items} {plan.resumen.items === 1 ? "ítem" : "ítems"}
          {plan.resumen.itemsConDatosInvalidos > 0 &&
            ` · ${plan.resumen.itemsConDatosInvalidos} con datos inválidos: quedan anotados para revisar`}
        </p>
        <p className="text-base font-semibold tabular-nums text-neutral-950">
          Total al convertir: {money(Number(plan.resumen.totalCliente))}
        </p>
      </div>
    </section>
  );
}
