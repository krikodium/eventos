import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { puedeVerFinanzas } from "@/lib/acceso-finanzas";
import { permisosDe, puedeVerSeccion } from "@/lib/permisos";
import { fetchCarteraEventos, resumenCobranza, totalesCartera } from "@/lib/cartera-eventos";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { SectionHeading } from "@/components/layout/section-heading";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { KpiBand } from "@/components/ui/kpi-band";
import { CarteraEventos } from "@/components/dashboard/cartera-eventos";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { importeConMoneda } from "@/components/dashboard/importes-por-moneda";

function mensajeError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return "No hay conexión con la base de datos. Probá de nuevo en unos minutos.";
  }
  return "Ocurrió un error al cargar la información. Si persiste, avisá al administrador.";
}

export default async function FinanzasPage() {
  const session = await auth();
  if (!session?.user || !puedeVerFinanzas(session.user)) redirect("/");

  const verMontosPresupuesto = permisosDe(session.user)?.verMontosPresupuesto === true;
  const puedeUsarCaja = puedeVerSeccion(session.user, "cajaChica");
  const encabezado = (
    <PageHeader eyebrow="Gestión financiera" title="Finanzas" description="Flujo de fondos y cartera de eventos."
      actions={<Button href="/reportes" variant="secondary">Abrir reportes</Button>} />
  );

  const resultado = await fetchCarteraEventos({ verMontosPresupuesto }).then(cartera => ({
    cartera,
    totales: totalesCartera(cartera),
    cobranza: verMontosPresupuesto ? resumenCobranza(cartera) : null,
  })).catch((error: unknown) => {
    console.error("[FinanzasPage] Error al cargar la información financiera:", error);
    return { error: mensajeError(error) };
  });
  if ("error" in resultado) {
    return <AppShell>{encabezado}<Alert tone="danger" title="No se pudieron cargar las finanzas">{resultado.error}</Alert></AppShell>;
  }

  const { cartera, totales, cobranza } = resultado;
  const costos = [
    { label: "Proveedores", value: totales.proveedores },
    { label: "Utileros", value: totales.utileros },
    { label: "Caja chica", value: totales.cajaChica },
  ];

  return (
    <AppShell>
      {encabezado}
      <div className="space-y-6">
        <nav aria-label="Acciones de finanzas" className="flex flex-wrap gap-2">
          {puedeUsarCaja && <Button href="/caja-chica">Registrar movimiento</Button>}
          <Button href="#cartera" variant="secondary">Cartera de eventos</Button>
          <Button href="/eventos" variant="secondary">Ver eventos</Button>
        </nav>

        {totales.eventosSinTipoCambio > 0 && <Alert tone="warning">
          Hay {totales.eventosSinTipoCambio} eventos con tipo de cambio pendiente. El flujo y el resultado en ARS los excluyen.
        </Alert>}

        <KpiBand label="Resumen financiero" items={[
          { label: "Resultado a hoy", value: importeConMoneda(totales.resultado, "ARS"), tone: totales.resultado < 0 ? "negative" : "neutral" },
          { label: "Ingresos cobrados", value: importeConMoneda(totales.cobrado, "ARS") },
          { label: "Egresos registrados", value: importeConMoneda(totales.egresos, "ARS") },
          ...(cobranza ? (["ARS", "USD"] as const).map(moneda => ({
            label: `Por cobrar en ${moneda}`,
            value: importeConMoneda(cobranza.porCobrar[moneda], moneda),
            hint: cobranza.avance[moneda] === null ? undefined : `${cobranza.avance[moneda].toFixed(0)}% cobrado`,
          })) : []),
        ]} />
        {cobranza && cobranza.presupuestosPendientes > 0 && (
          <Alert tone="warning">Hay {cobranza.presupuestosPendientes} presupuestos pendientes de conversión fuera del saldo por cobrar.</Alert>
        )}
        {cobranza && cobranza.cobrosOtraMoneda > 0 && (
          <Alert tone="warning">Hay {cobranza.cobrosOtraMoneda} eventos con cobros en una moneda que su presupuesto no tiene. Quedan fuera del saldo por cobrar.</Alert>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="min-w-0">
            <SectionHeading title="Composición del flujo"
              description="Los movimientos en USD se expresan en ARS con el tipo de cambio del movimiento o del evento."
              className="mb-3" />
            <DashboardCharts ingresos={totales.cobrado} pagos={totales.proveedores} utileros={totales.utileros} cajaChica={totales.cajaChica} />
          </section>
          <section className="min-w-0">
            <SectionHeading title="Distribución de egresos" description="Importes en pesos argentinos." className="mb-3" />
            <dl className="divide-y divide-border-subtle border-y border-border-subtle">
              {costos.map(({ label, value }) => (
                <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
                  <dt className="text-neutral-600">{label}</dt>
                  <dd className="font-semibold tabular-nums [overflow-wrap:anywhere]">{importeConMoneda(value, "ARS")}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <div id="cartera" className="scroll-mt-[calc(var(--app-header-h)+1rem)]">
          <CarteraEventos eventos={cartera} verMontosPresupuesto={verMontosPresupuesto} referencia={new Date().toISOString()} />
        </div>
      </div>
    </AppShell>
  );
}
