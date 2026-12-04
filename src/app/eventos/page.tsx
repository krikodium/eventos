import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { KpiBand } from "@/components/ui/kpi-band";
import { EventosListado, type EventoListado } from "@/components/eventos/eventos-listado";
import { TIPO_EVENTO, ESTADO_EVENTO } from "@/lib/estados";
import { fechaArgentina } from "@/lib/fechas";
import { permisosDe } from "@/lib/permisos";
import { presupuestosVigentesPorEvento } from "@/lib/presupuestos/vigente";
import { prisma } from "@/lib/prisma";

type EventosPageProps = {
  searchParams?: Promise<{
    q?: string | string[];
    estado?: string | string[];
    tipo?: string | string[];
  }>;
};

export default async function EventosPage({ searchParams }: EventosPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  if (!session?.user) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const verMontosPresupuesto = permisosDe(session.user)?.verMontosPresupuesto === true;
  const inicial = {
    q: typeof params?.q === "string" ? params.q.trim() : "",
    estado: typeof params?.estado === "string" && Object.hasOwn(ESTADO_EVENTO, params.estado) ? params.estado : "",
    tipo: typeof params?.tipo === "string" && Object.hasOwn(TIPO_EVENTO, params.tipo) ? params.tipo : "",
  };

  const todos = await prisma.evento.findMany({
    orderBy: [{ fecha: "desc" }, { id: "desc" }],
    select: {
      id: true,
      nombre: true,
      cliente: true,
      organizadora: true,
      provincia: true,
      localidad: true,
      presupuestoNro: true,
      estado: true,
      tipo: true,
      fecha: true,
      _count: { select: { pagosProveedores: true, diasUtileros: true, ingresos: true } },
    },
  });

  const vigentes = verMontosPresupuesto ? await presupuestosVigentesPorEvento(todos.map(e => e.id)) : null;
  const eventos: EventoListado[] = todos.map((e) => {
    const vigente = vigentes?.get(e.id);
    return {
      id: e.id,
      nombre: e.nombre,
      cliente: e.cliente,
      organizadora: e.organizadora,
      provincia: e.provincia,
      localidad: e.localidad,
      presupuestoNro: vigente?.presupuestoNro ?? e.presupuestoNro,
      presupuesto: vigente ? { totales: vigente.totales, pendienteConversion: vigente.pendienteConversion } : null,
      estado: e.estado,
      tipo: e.tipo,
      fecha: fechaArgentina(e.fecha),
      movimientos: {
        ingresos: e._count.ingresos,
        pagos: e._count.pagosProveedores,
        utileros: e._count.diasUtileros,
      },
    };
  });

  const hoy = fechaArgentina(new Date());
  const proximos = eventos.filter((e) => e.fecha >= hoy);
  const proximo = proximos.at(-1);
  const activos = todos.filter((e) => ["CONFIRMADO", "EN_CURSO"].includes(e.estado)).length;
  const borradores = todos.filter((e) => e.estado === "BORRADOR").length;

  const metricas = [
    { label: "Eventos", value: todos.length },
    { label: "Confirmados / en curso", value: activos },
    { label: "Próximos", value: proximos.length },
    { label: "Borradores", value: borradores },
  ];

  return (
    <AppShell>
        <PageHeader
          eyebrow="Gestión operativa"
          title="Eventos"
          description="Buscá un evento para ver sus cobros, pagos a proveedores, utileros y caja chica."
          actions={isAdmin && <Button href="/eventos/nuevo">Nuevo evento</Button>}
        />

        <KpiBand label="Resumen de eventos" className="mb-6"
          template="repeat(4, minmax(0, 1fr)) minmax(0, 1.6fr)"
          items={[...metricas, {
            label: "Próximo evento",
            value: proximo ? (
              <Link href={`/eventos/${proximo.id}`} className="inline-flex min-h-11 flex-col justify-center text-sm hover:text-accent-700">
                <span className="[overflow-wrap:anywhere]">{proximo.nombre}</span>
                <span className="text-xs font-normal text-neutral-600 [overflow-wrap:anywhere]">
                  {proximo.cliente} · {new Date(proximo.fecha).toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" })}
                </span>
              </Link>
            ) : <span className="text-sm">Sin próximos eventos</span>,
          }]} />

      <EventosListado eventos={eventos} inicial={inicial} isAdmin={isAdmin} hoy={hoy} verMontosPresupuesto={verMontosPresupuesto} />
    </AppShell>
  );
}
