import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { PageHeader } from "@/components/layout/page-header";
import { EventosListado, type EventoListado } from "@/components/eventos/eventos-listado";
import { TIPO_EVENTO, ESTADO_EVENTO } from "@/lib/estados";
import { prisma } from "@/lib/prisma";

type EventosPageProps = {
  searchParams?: Promise<{
    q?: string;
    estado?: string;
    tipo?: string;
  }>;
};

export default async function EventosPage({ searchParams }: EventosPageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const verMontosPresupuesto = session.user.permisos?.verMontosPresupuesto === true;
  const params = await searchParams;
  const inicial = {
    q: params?.q?.trim() ?? "",
    estado: params?.estado && Object.hasOwn(ESTADO_EVENTO, params.estado) ? params.estado : "",
    tipo: params?.tipo && Object.hasOwn(TIPO_EVENTO, params.tipo) ? params.tipo : "",
  };

  const todos = await prisma.evento.findMany({
    orderBy: { fecha: "desc" },
    select: {
      id: true,
      nombre: true,
      cliente: true,
      organizadora: true,
      provincia: true,
      localidad: true,
      presupuestoNro: true,
      presupuestoTotal: verMontosPresupuesto,
      estado: true,
      tipo: true,
      fecha: true,
      _count: { select: { pagosProveedores: true, diasUtileros: true, ingresos: true } },
    },
  });

  const eventos: EventoListado[] = todos.map((e) => ({
    id: e.id,
    nombre: e.nombre,
    cliente: e.cliente,
    organizadora: e.organizadora,
    provincia: e.provincia,
    localidad: e.localidad,
    presupuestoNro: e.presupuestoNro,
    presupuestoTotal: verMontosPresupuesto ? e.presupuestoTotal : null,
    estado: e.estado,
    tipo: e.tipo,
    fecha: e.fecha.toISOString(),
    movimientos: {
      ingresos: e._count.ingresos,
      pagos: e._count.pagosProveedores,
      utileros: e._count.diasUtileros,
    },
  }));

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const proximos = todos.filter((e) => e.fecha >= hoy);
  const proximo = proximos.slice().sort((a, b) => a.fecha.getTime() - b.fecha.getTime())[0];
  const activos = todos.filter((e) => ["CONFIRMADO", "EN_CURSO"].includes(e.estado)).length;
  const borradores = todos.filter((e) => e.estado === "BORRADOR").length;

  const metricas = [
    { label: "Eventos", value: todos.length },
    { label: "Confirmados / en curso", value: activos },
    { label: "Próximos", value: proximos.length },
    { label: "Borradores", value: borradores },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          eyebrow="Gestión operativa"
          title="Eventos"
          description="Buscá un evento para ver sus cobros, pagos a proveedores, utileros y caja chica."
          actions={
            isAdmin && (
              <Link href="/eventos/nuevo" className="btn btn-primary">
                Nuevo evento
              </Link>
            )
          }
        />

        <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-neutral-200 bg-white sm:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)] sm:divide-x sm:divide-neutral-200">
          <dl className="contents">
            {metricas.map((m) => (
              <div key={m.label} className="border-b border-neutral-100 px-5 py-4 sm:border-b-0">
                <dt className="text-[12px] font-medium text-neutral-500">{m.label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-neutral-950">{m.value}</dd>
              </div>
            ))}
          </dl>
          <div className="col-span-2 px-5 py-4 sm:col-span-1">
            <p className="text-[12px] font-medium text-neutral-500">Próximo evento</p>
            {proximo ? (
              <Link href={`/eventos/${proximo.id}`} className="group mt-1 block">
                <span className="block truncate text-[15px] font-semibold text-neutral-950 group-hover:text-accent-700">
                  {proximo.nombre}
                </span>
                <span className="block text-[12.5px] text-neutral-500" suppressHydrationWarning>
                  {proximo.cliente} ·{" "}
                  {proximo.fecha.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" })}
                </span>
              </Link>
            ) : (
              <p className="mt-1 text-[13px] text-neutral-500">No hay eventos próximos.</p>
            )}
          </div>
        </section>

        <EventosListado eventos={eventos} inicial={inicial} isAdmin={isAdmin} />
      </main>
    </div>
  );
}
