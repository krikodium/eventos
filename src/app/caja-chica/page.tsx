import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";
import { CajaMovil, type CajaEvento } from "@/components/caja/caja-movil";
import { saldosCajaPorMoneda } from "@/lib/saldos-caja";
import { puedeVerSeccion } from "@/lib/permisos";

export default async function CajaChicaPage({
  searchParams,
}: {
  searchParams: Promise<{ evento?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");
  if (!puedeVerSeccion(session.user, "cajaChica")) redirect("/");

  const { evento: eventoInicial } = await searchParams;

  // Solo eventos vigentes: cargar un gasto en un evento facturado hace un año
  // casi siempre es un error de selección.
  const eventos = await prisma.evento.findMany({
    where: { estado: { in: ["BORRADOR", "CONFIRMADO", "EN_CURSO", "FINALIZADO"] } },
    orderBy: { fecha: "desc" },
    select: {
      id: true,
      nombre: true,
      cliente: true,
      fecha: true,
      estado: true,
      cajaChica: {
        orderBy: { fecha: "desc" },
        select: {
          id: true,
          monto: true,
          sentido: true,
          metodoPago: true,
          concepto: true,
          empleadaEncargada: true,
          fecha: true,
        },
      },
    },
  });

  const cajas: CajaEvento[] = eventos.map((e) => ({
    id: e.id,
    nombre: e.nombre,
    cliente: e.cliente,
    fecha: e.fecha.toISOString(),
    estado: e.estado,
    ...saldosCajaPorMoneda(e.cajaChica),
    movimientos: e.cajaChica.map((m) => ({
      id: m.id,
      monto: m.monto,
      sentido: m.sentido ?? "EGRESO",
      metodoPago: m.metodoPago ?? null,
      concepto: m.concepto,
      empleadaEncargada: m.empleadaEncargada,
      fecha: m.fecha.toISOString(),
    })),
  }));

  return (
    <AppShell>
      <PageHeader eyebrow="Operación" title="Caja chica" description="Registrá gastos y reposiciones por evento." />
      <CajaMovil
        eventos={cajas}
        nombreUsuario={session.user.name ?? session.user.email ?? ""}
        eventoInicial={eventoInicial}
      />
    </AppShell>
  );
}
