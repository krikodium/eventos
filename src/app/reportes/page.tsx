import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { ReportesView } from "@/components/reportes/reportes-view";
import { PageHeader } from "@/components/layout/page-header";
import { puedeVerFinanzas } from "@/lib/acceso-finanzas";

export default async function ReportesPage() {
  const session = await auth();
  if (!session?.user || !puedeVerFinanzas(session.user)) redirect("/");

  return (
    <div className="min-h-screen bg-neutral-50">
      <Navbar />
      <main className="mx-auto max-w-[1480px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader eyebrow="Análisis" title="Reportes financieros" description="Rendición anual por evento y por mes, todo en pesos con el tipo de cambio de cada pago. Análisis de flujo por período." />
        <ReportesView />
      </main>
    </div>
  );
}
