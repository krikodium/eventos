import Link from "next/link";
import { Badge, EstadoEventoBadge } from "@/components/ui/estado-badge";
import { formatMonto } from "@/lib/montos-input";
import type { PresupuestoVigente } from "@/lib/presupuestos/vigente";
import type { TotalesDTO } from "@/lib/presupuestos/totales";
import { EliminarPresupuesto } from "./eliminar-presupuesto";

export type EventoParaLanding = {
  id: string;
  nombre: string;
  cliente: string;
  fecha: Date;
  estado: string;
  vigente: PresupuestoVigente | null;
};

export type PresupuestoLibre = {
  id: string;
  evento: string;
  cliente: string;
  presupuestoNro: string | null;
  createdAt: Date;
  totales: TotalesDTO;
  pendienteConversion: boolean;
};

function fechaCorta(value: Date): string {
  return value.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** ARS y USD por separado. Nunca se suman. */
function Totales({ totales }: { totales: TotalesDTO }) {
  const ars = Number(totales.ARS);
  const usd = Number(totales.USD);
  return (
    <span className="tabular-nums">
      {formatMonto(ars, "ARS")}
      {usd > 0 && <span className="text-neutral-500"> + {formatMonto(usd, "USD")}</span>}
    </span>
  );
}

export function PresupuestosLanding({
  eventos,
  libres,
}: {
  eventos: EventoParaLanding[];
  libres: PresupuestoLibre[];
}) {
  return (
    <div className="space-y-10">
      {/* Libres primero: son los que esperan una acción (convertir o crear el evento). */}
      <section aria-labelledby="libres-titulo">
        <div className="mb-4">
          <p className="section-eyebrow">Sin evento</p>
          <h2 id="libres-titulo" className="text-lg font-semibold tracking-[-0.01em] text-neutral-950">
            Presupuestos libres
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Todavía no son eventos. Cuando el cliente confirme, abrilo y usá “Crear evento”.
          </p>
        </div>

        {libres.length === 0 ? (
          <div className="card px-6 py-10 text-center">
            <p className="text-sm text-neutral-500">No hay presupuestos sin evento.</p>
            <Link href="/presupuestos/nuevo" className="btn btn-secondary btn-sm mt-4">
              Presupuestar sin evento
            </Link>
          </div>
        ) : (
          <ul className="card divide-y divide-neutral-100 overflow-hidden">
            {libres.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/presupuestos/${p.id}`}
                      className="break-words font-semibold text-neutral-950 hover:text-accent-700"
                    >
                      {p.evento}
                    </Link>
                    {p.pendienteConversion ? (
                      <Badge tono="warning">Para convertir</Badge>
                    ) : (
                      <Badge>Sin evento</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-neutral-500">
                    {p.cliente}
                    {p.presupuestoNro && ` · Nº ${p.presupuestoNro}`} · creado {fechaCorta(p.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                  <p className="text-sm font-semibold text-neutral-900">
                    {p.pendienteConversion ? (
                      <span className="font-normal text-amber-800">Pendiente de conversión</span>
                    ) : (
                      <Totales totales={p.totales} />
                    )}
                  </p>
                  <div className="flex items-start gap-2">
                    <Link href={`/presupuestos/${p.id}`} className="btn btn-secondary btn-sm">
                      {p.pendienteConversion ? "Revisar" : "Abrir"}
                    </Link>
                    <EliminarPresupuesto id={p.id} nombre={p.evento} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="eventos-titulo">
        <div className="mb-4">
          <p className="section-eyebrow">Eventos</p>
          <h2 id="eventos-titulo" className="text-lg font-semibold tracking-[-0.01em] text-neutral-950">
            Presupuesto de cada evento
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Se muestra la versión vigente (la última). Abrila para editar, o creá una versión nueva.
          </p>
        </div>

        {eventos.length === 0 ? (
          <div className="card px-6 py-10 text-center">
            <p className="text-sm text-neutral-500">Todavía no hay eventos cargados.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Link href="/eventos/nuevo" className="btn btn-secondary btn-sm">
                Crear evento
              </Link>
              <Link href="/presupuestos/nuevo" className="btn btn-primary btn-sm">
                Presupuestar sin evento
              </Link>
            </div>
          </div>
        ) : (
          <ul className="card divide-y divide-neutral-100 overflow-hidden">
            {eventos.map((evento) => {
              const v = evento.vigente;
              return (
                <li
                  key={evento.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/eventos/${evento.id}`}
                        className="break-words font-semibold text-neutral-950 hover:text-accent-700"
                      >
                        {evento.nombre}
                      </Link>
                      <EstadoEventoBadge estado={evento.estado} />
                    </div>
                    <p className="mt-0.5 text-sm text-neutral-500">
                      {evento.cliente} · {fechaCorta(evento.fecha)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="text-sm sm:text-right">
                      {v ? (
                        <>
                          <p className="font-semibold text-neutral-900">
                            {v.pendienteConversion ? (
                              <span className="font-normal text-amber-800">Para convertir</span>
                            ) : (
                              <Totales totales={v.totales} />
                            )}
                          </p>
                          <p className="text-xs text-neutral-500">
                            {v.presupuestoNro ? `Nº ${v.presupuestoNro} · ` : ""}
                            {v.versiones === 1 ? "1 versión" : `${v.versiones} versiones`}
                          </p>
                        </>
                      ) : (
                        <p className="text-neutral-500">Sin presupuesto</p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {v ? (
                        <>
                          <Link href={`/presupuestos/${v.id}`} className="btn btn-secondary btn-sm">
                            Abrir
                          </Link>
                          <Link href={`/presupuestos/nuevo?eventoId=${evento.id}`} className="btn btn-ghost btn-sm">
                            Nueva versión
                          </Link>
                        </>
                      ) : (
                        <Link href={`/presupuestos/nuevo?eventoId=${evento.id}`} className="btn btn-primary btn-sm">
                          Presupuestar
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
