import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { ReportesView } from "@/components/reportes/reportes-view";
import { PageHeader } from "@/components/layout/page-header";
import { puedeVerFinanzas } from "@/lib/acceso-finanzas";

export default async function ReportesPage() {
  const session = await auth();
  if (!session?.user || !puedeVerFinanzas(session.user)) redirect("/");

  return (
    <AppShell>
      <PageHeader eyebrow="Análisis" title="Reportes financieros" description="Rendición y análisis de flujo en pesos, con el tipo de cambio de cada movimiento." />
      <ReportesView />
    </AppShell>
  );
}
