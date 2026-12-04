"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, EstadoEventoBadge } from "@/components/ui/estado-badge";
import { decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { TIPO_TAREA, TAREAS_POR_DIA, estadoPago } from "@/lib/estados";
import { fechaArgentina } from "@/lib/fechas";
import type { Prisma } from "@prisma/client";

type HistorialItem = {
  evento: {
    id: string;
    nombre: string;
    cliente: string;
    fecha: string;
    estado: string;
  };
  tareas: { id: string; tipo: string; dias: number; monto: number }[];
  total: Prisma.Decimal;
  registrado: Prisma.Decimal;
};

const date = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function Chevron({ abierto }: { abierto: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 ${
        abierto ? "rotate-180" : ""
      }`}
    >
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Una participación en un evento. Cerrada muestra solo lo que se necesita para
 * decidir si vale la pena abrirla; el detalle de tareas y pagos va adentro.
 */
export function HistorialEvento({
  item,
  defaultOpen = false,
}: {
  item: HistorialItem;
  defaultOpen?: boolean;
}) {
  const [abierto, setAbierto] = useState(defaultOpen);
  const pago = estadoPago(item.total.toNumber(), item.registrado.toNumber());
  const pendiente = item.total.sub(item.registrado);
  const cantidad = item.tareas.length;

  return (
    <div className="border-b border-neutral-100 last:border-0">
      <Button
        variant="ghost"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        className="w-full justify-start gap-3 py-3 text-left sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-neutral-950">
            {item.evento.nombre}
          </span>
          <span className="mt-0.5 block truncate text-xs text-neutral-500">
            {item.evento.cliente}
            {cantidad > 0 && ` · ${cantidad} ${cantidad === 1 ? "tarea" : "tareas"}`}
          </span>
          <span className="block text-xs font-normal text-neutral-500">
            {date.format(new Date(`${fechaArgentina(new Date(item.evento.fecha))}T12:00:00`))}
          </span>
        </span>

        <span className="hidden shrink-0 sm:block">
          <EstadoEventoBadge estado={item.evento.estado} />
        </span>

        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold tabular-nums text-neutral-950">
            {importeEvento(item.total, "ARS")}
          </span>
          {pago.pendiente > 0 && (
            <span className="mt-0.5 block text-[11px] font-medium tabular-nums text-amber-700">
              resta {importeEvento(pendiente, "ARS")}
            </span>
          )}
        </span>

        <Chevron abierto={abierto} />
      </Button>

      {abierto && (
        <div className="px-4 pb-5 sm:px-5">
          <div className="mb-4 flex flex-wrap items-center gap-2 sm:hidden">
            <EstadoEventoBadge estado={item.evento.estado} />
          </div>

          {cantidad > 0 ? (
            <dl className="divide-y divide-neutral-100 border-y border-neutral-100">
              {item.tareas.map((tarea) => (
                <div key={tarea.id} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-sm text-neutral-700">
                    {TIPO_TAREA[tarea.tipo] ?? tarea.tipo}
                    {TAREAS_POR_DIA.has(tarea.tipo) && (
                      <span className="ml-2 text-xs text-neutral-500">
                        {tarea.dias} {tarea.dias === 1 ? "día" : "días"}
                      </span>
                    )}
                  </dt>
                  <dd className="text-sm font-medium tabular-nums text-neutral-900">
                    {importeEvento(decimalEvento(tarea.monto), "ARS")}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="border-y border-neutral-100 py-3 text-sm text-neutral-500">
              Asignado al evento, sin tareas cargadas.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <span className="text-neutral-500">
                Registrado{" "}
                <strong className="font-semibold tabular-nums text-neutral-900">
                  {importeEvento(item.registrado, "ARS")}
                </strong>
              </span>
              <Badge tono={pago.tono}>
                {pago.label}
              </Badge>
            </div>
            <Button href={`/eventos/${item.evento.id}`} variant="ghost">Abrir evento</Button>
          </div>
        </div>
      )}
    </div>
  );
}
