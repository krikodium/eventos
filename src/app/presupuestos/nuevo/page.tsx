import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";
import { EstadoEventoBadge } from "@/components/ui/estado-badge";
import { NuevoPresupuestoForm } from "@/components/presupuestos/nuevo-presupuesto-form";
import { idValido } from "@/lib/presupuestos/api";
import { formatMonto } from "@/lib/montos-input";
import { totalesDePresupuesto } from "@/lib/presupuestos/totales";

export default async function NuevoPresupuestoPage({
  searchParams,
}: {
  searchParams: Promise<{ eventoId?: string; presupuestoId?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/eventos");

  const { eventoId, presupuestoId } = await searchParams;
  // Enlaces viejos al generador (?presupuestoId=) abren el editor.
  if (presupuestoId && idValido(presupuestoId)) redirect(`/presupuestos/${presupuestoId}`);

  const evento =
    eventoId && idValido(eventoId)
      ? await prisma.evento.findUnique({
          where: { id: eventoId },
          select: {
            id: true,
            nombre: true,
            cliente: true,
            organizadora: true,
            fecha: true,
            estado: true,
            presupuestoNro: true,
            formaPagoAcordada: true,
            presupuestos: {
              orderBy: { createdAt: "desc" },
              select: { id: true, presupuestoNro: true, createdAt: true, totalArs: true, totalUsd: true },
            },
          },
        })
      : null;
  const eventoNoEncontrado = Boolean(eventoId) && !evento;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Nuevo presupuesto"
          title={evento ? evento.nombre : "Presupuesto sin evento"}
          description={
            evento
              ? "Queda como una versión nueva del presupuesto de este evento."
              : "Presupuesto libre: cuando el cliente confirme, creás el evento desde el editor."
          }
          actions={
            <Link href="/presupuestos" className="btn btn-secondary btn-sm">
              ← Presupuestos
            </Link>
          }
        />

        <div className="space-y-6">
          {eventoNoEncontrado && (
            <p role="alert" className="form-error">
              No encontramos ese evento. Podés crear el presupuesto sin evento y vincularlo después creando el evento
              desde el editor.
            </p>
          )}

          {evento && (
            <section className="card p-5" aria-label="Evento">
              <div className="flex flex-wrap items-center gap-2">
                <p className="section-eyebrow mb-0">Evento</p>
                <EstadoEventoBadge estado={evento.estado} />
              </div>
              <p className="mt-2 text-sm text-neutral-600">
                {evento.cliente} · {evento.fecha.toLocaleDateString("es-AR", { timeZone: "UTC" })}
              </p>
              {evento.presupuestos.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm text-neutral-600">
                    Ya tiene {evento.presupuestos.length}{" "}
                    {evento.presupuestos.length === 1 ? "presupuesto" : "presupuestos"}. Si querés corregir uno, abrilo
                    en vez de crear otro:
                  </p>
                  <ul className="mt-2 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                    {evento.presupuestos.map((p, i) => {
                      const t = totalesDePresupuesto(p);
                      return (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                          <span className="text-neutral-700">
                            {p.presupuestoNro ? `Nº ${p.presupuestoNro}` : "Sin número"} ·{" "}
                            {p.createdAt.toLocaleDateString("es-AR")}
                            {i === 0 && <span className="ml-2 font-semibold text-accent-700">vigente</span>}
                          </span>
                          <span className="flex items-center gap-3">
                            <span className="tabular-nums text-neutral-900">
                              {formatMonto(Number(t.ARS), "ARS")}
                              {Number(t.USD) > 0 && ` + ${formatMonto(Number(t.USD), "USD")}`}
                            </span>
                            <Link href={`/presupuestos/${p.id}`} className="btn btn-ghost btn-sm">
                              Abrir
                            </Link>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          )}

          <NuevoPresupuestoForm
            evento={
              evento
                ? {
                    id: evento.id,
                    nombre: evento.nombre,
                    cliente: evento.cliente,
                    organizadora: evento.organizadora,
                    fecha: evento.fecha.toISOString().slice(0, 10),
                    presupuestoNro: evento.presupuestoNro,
                    formaPagoAcordada: evento.formaPagoAcordada,
                  }
                : null
            }
          />
        </div>
      </main>
    </div>
  );
}
