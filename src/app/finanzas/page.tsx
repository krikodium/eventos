import Link from "next/link";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { puedeVerFinanzas } from "@/lib/acceso-finanzas";
import { fetchCarteraEventos, totalesCartera, type EventoCartera } from "@/lib/cartera-eventos";
import { Navbar } from "@/components/layout/navbar";
import { FinanceIcon } from "@/components/ui/finance-icon";
import { PageHeader } from "@/components/layout/page-header";
import { CarteraEventos } from "@/components/dashboard/cartera-eventos";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";

function mensajeError(error: unknown): string {
  // El detalle técnico va al log del servidor; en pantalla, un mensaje accionable.
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return "No hay conexión con la base de datos. Probá de nuevo en unos minutos.";
  }
  return "Ocurrió un error al cargar la información. Si persiste, avisá al administrador.";
}

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default async function FinanzasPage() {
  const session = await auth();
  if (!session?.user || !puedeVerFinanzas(session.user)) redirect("/");

  let cartera: EventoCartera[] = [];
  let errorCarga: string | null = null;
  try {
    cartera = await fetchCarteraEventos();
  } catch (error) {
    errorCarga = mensajeError(error);
    console.error("[FinanzasPage] Error al cargar la información financiera:", error);
  }

  const totales = totalesCartera(cartera);


  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="finance-main px-4 py-8 sm:px-6 lg:py-10">
        <PageHeader
          eyebrow="Gestión financiera"
          title="Finanzas"
          description="Una mirada clara sobre el dinero de tus eventos."
          status="Acceso restringido"
          actions={
            <Link
              href="/reportes"
              className="finance-action"
            >
              <FinanceIcon name="report" /> Abrir reportes
            </Link>
          }
        />

        {errorCarga ? (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-950 shadow-sm">
            <h2 className="text-sm font-semibold">No se pudieron cargar las finanzas</h2>
            <p className="mt-1 text-sm text-rose-800">
              Los importes no se reemplazaron por cero. Revisá la conexión o el esquema y volvé a intentar.
            </p>
            <p className="mt-2 text-sm">{errorCarga}</p>
          </section>
        ) : (
          <>
            <nav aria-label="Acciones de finanzas" className="mb-8 flex flex-wrap gap-3">
              {(session.user.role === "ADMIN" || session.user.permisos?.cajaChicaVer) && <Link href="/caja-chica" className="finance-action finance-action-primary"><FinanceIcon name="plus" /> Registrar movimiento</Link>}
              <Link href="#cartera" className="finance-action"><FinanceIcon name="wallet" /> Cartera de eventos</Link>
              <Link href="/eventos" className="finance-action"><FinanceIcon name="out" /> Ver eventos</Link>
            </nav>

            {totales.eventosSinTipoCambio > 0 && <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{totales.eventosSinTipoCambio} evento(s) con tipo de cambio pendiente. Sus importes están excluidos del resumen.</p>}
            <div className="finance-summary-grid">
              <section className="finance-card finance-result">
                <div className="flex items-center justify-between gap-4"><h2 className="finance-section-title">Resultado a hoy</h2><span className="finance-icon"><FinanceIcon name="chart" /></span></div>
                <p className={`finance-result-value ${totales.resultado < 0 ? "text-rose-700" : ""}`}>{money.format(totales.resultado)} <span>ARS</span></p>
                <p className="mt-2 text-sm text-neutral-500">Ingresos cobrados menos egresos registrados</p>
                <dl className="finance-result-details">
                  <div><dt><span className="text-emerald-600">↙</span> Ingresos cobrados</dt><dd>{money.format(totales.cobrado)}</dd></div>
                  <div><dt><span className="text-rose-500">↗</span> Egresos registrados</dt><dd>{money.format(totales.egresos)}</dd></div>
                </dl>
                <div className="finance-result-footer"><span>Todos los eventos</span><span>Importes en ARS</span></div>
              </section>
              <section className="finance-card p-6 sm:p-7">
                <div className="mb-6 flex items-center justify-between"><h2 className="finance-section-title">Por cobrar</h2><span className="finance-icon"><FinanceIcon name="in" /></span></div>
                <p className="text-3xl font-medium tracking-tight tabular-nums">{money.format(totales.porCobrar)} <span className="text-sm text-neutral-400">ARS</span></p>
                <p className="mt-2 text-sm text-neutral-500">Saldo pendiente de la cartera</p>
                <div className="mt-7 border-t border-neutral-100 pt-5">
                  <div className="flex items-center justify-between gap-4 text-sm"><span className="text-neutral-500">Avance de cobranza</span><span className="font-medium">{totales.avance === null ? "Sin presupuesto" : `${totales.avance.toFixed(0)}%`}</span></div>
                  <div className="finance-progress mt-3" role="progressbar" aria-label="Avance de cobranza" aria-valuemin={0} aria-valuemax={100} aria-valuenow={totales.avance === null ? undefined : Math.min(100, Math.max(0, totales.avance))}><div style={{ width: `${Math.min(100, Math.max(0, totales.avance ?? 0))}%` }} /></div>
                  <Link href="#cartera" className="finance-text-link mt-5 inline-flex">Revisar cartera <span aria-hidden="true">→</span></Link>
                </div>
              </section>
            </div>

            <div className="finance-summary-grid my-6">
              <section className="finance-card p-6 sm:p-7">
                <h2 className="finance-section-title">Composición del flujo</h2>
                <p className="mb-6 mt-2 text-xs leading-relaxed text-neutral-500">Ingresos y egresos en ARS. Los movimientos USD usan el tipo de cambio de cada evento.</p>
                <DashboardCharts ingresos={totales.cobrado} pagos={totales.proveedores} utileros={totales.utileros} cajaChica={totales.cajaChica} palette="finance" />
              </section>
              <section className="finance-card p-6 sm:p-7">
                <div className="mb-6 flex items-center justify-between"><h2 className="finance-section-title">Distribución de egresos</h2><span className="finance-icon"><FinanceIcon name="out" /></span></div>
                <dl className="finance-costs">
                  {[{ label: "Proveedores", value: totales.proveedores, icon: "report" as const }, { label: "Utileros", value: totales.utileros, icon: "history" as const }, { label: "Caja chica", value: totales.cajaChica, icon: "wallet" as const }].map((item) => <div key={item.label}><dt><span className="finance-icon"><FinanceIcon name={item.icon} /></span>{item.label}</dt><dd>{money.format(item.value)}</dd></div>)}
                </dl>
                <p className="mt-5 border-t border-neutral-100 pt-4 text-xs text-neutral-500">Todos los importes expresados en pesos argentinos.</p>
              </section>
            </div>
            <div id="cartera" className="scroll-mt-6">
            <CarteraEventos eventos={cartera} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
