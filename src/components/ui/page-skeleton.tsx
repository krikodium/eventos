import { Navbar } from "@/components/layout/navbar";
import type { ComponentPropsWithoutRef } from "react";

/**
 * Skeleton de ruta para los `loading.tsx`. Plano y neutro, con la misma geometría que la página real:
 * mismo <main> que <AppShell>, encabezado sin tarjeta (como <PageHeader>), banda de métricas y superficies.
 *
 *   export default function Loading() { return <PageSkeleton variant="list" />; }
 *
 * Variantes: dashboard (Inicio, Reportes, Finanzas) · list (listados) · form (altas y editores)
 * · detail (detalle de evento, fichas) · finance (Caja chica).
 */

type PageSkeletonVariant = "dashboard" | "list" | "form" | "detail" | "finance";

function Bone({ className = "", ...props }: ComponentPropsWithoutRef<"div">) {
  return <div className={`skeleton-bone ${className}`} aria-hidden="true" {...props} />;
}

function HeaderSkeleton({ actions = true }: { actions?: boolean }) {
  return (
    <div className="mb-8 flex flex-col gap-5 pt-1 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1 space-y-3">
        <Bone className="h-3 w-28" />
        <Bone className="h-9 w-full max-w-sm" />
        <Bone className="h-4 w-full max-w-xl" />
      </div>
      {actions ? <Bone className="h-11 w-40 rounded-xl" /> : null}
    </div>
  );
}

function KpiSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="kpi-band mb-6" style={{ "--kpi-cols": String(count) } as React.CSSProperties}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="kpi space-y-2">
          <Bone className="h-3 w-20" />
          <Bone className="h-7 w-28" />
        </div>
      ))}
    </div>
  );
}

function Rows({ count = 6 }: { count?: number }) {
  return (
    <div className="divide-y divide-neutral-100">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-4 md:grid-cols-[1.4fr_1fr_0.7fr_auto]">
          <div className="space-y-2">
            <Bone className="h-4 w-48 max-w-full" />
            <Bone className="h-3 w-28" />
          </div>
          <Bone className="hidden h-4 w-32 md:block" />
          <Bone className="hidden h-6 w-20 rounded-full md:block" />
          <Bone className="h-9 w-9 rounded-[10px]" />
        </div>
      ))}
    </div>
  );
}

function SectionTitle() {
  return <Bone className="mb-3 h-5 w-40" />;
}

function DashboardSkeleton() {
  return (
    <>
      <KpiSkeleton />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section>
          <SectionTitle />
          <div className="surface p-5">
            <div className="flex h-56 items-end gap-4 border-b border-neutral-100 px-2">
              {[38, 66, 48, 82, 58, 74].map((h, i) => (
                <Bone key={i} className="flex-1 rounded-b-none" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </section>
        <section>
          <SectionTitle />
          <div className="surface">
            <Rows count={4} />
          </div>
        </section>
      </div>
    </>
  );
}

function ListSkeleton() {
  return (
    <>
      <KpiSkeleton />
      <div className="mb-4 flex flex-wrap gap-3">
        <Bone className="h-11 w-full max-w-xs rounded-xl" />
        <Bone className="h-11 w-36 rounded-xl" />
      </div>
      <div className="surface">
        <Rows />
      </div>
    </>
  );
}

function Fields({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={i === 0 ? "space-y-2 md:col-span-2" : "space-y-2"}>
          <Bone className="h-3 w-24" />
          <Bone className="h-11 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section>
        <SectionTitle />
        <div className="surface p-5 sm:p-6">
          <Fields />
        </div>
      </section>
      <aside>
        <SectionTitle />
        <div className="surface space-y-4 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <Bone className="h-3 w-24" />
              <Bone className="h-4 w-20" />
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <>
      <div className="mb-6 flex gap-1 border-b border-neutral-200 py-2">
        {[72, 64, 60, 72, 84].map((w, i) => (
          <Bone key={i} className="h-9 rounded-lg" style={{ width: w }} />
        ))}
      </div>
      <KpiSkeleton />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section>
          <SectionTitle />
          <div className="surface">
            <Rows count={5} />
          </div>
        </section>
        <aside>
          <SectionTitle />
          <div className="surface space-y-4 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Bone key={i} className="h-4 w-full" />
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}

function FinanceSkeleton() {
  return (
    <>
      <KpiSkeleton count={2} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section>
          <SectionTitle />
          <div className="surface p-5 sm:p-6">
            <Fields count={4} />
            <Bone className="mt-6 h-11 w-full rounded-xl" />
          </div>
        </section>
        <section>
          <SectionTitle />
          <div className="surface">
            <Rows count={5} />
          </div>
        </section>
      </div>
    </>
  );
}

export function PageSkeleton({ variant = "list" }: { variant?: PageSkeletonVariant }) {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="route-skeleton app-main px-4 pt-6 pb-12 sm:px-6 lg:pt-10" aria-busy="true">
        <p role="status" className="sr-only">Cargando contenido…</p>
        <HeaderSkeleton actions={variant !== "detail"} />
        {variant === "dashboard" && <DashboardSkeleton />}
        {variant === "list" && <ListSkeleton />}
        {variant === "form" && <FormSkeleton />}
        {variant === "detail" && <DetailSkeleton />}
        {variant === "finance" && <FinanceSkeleton />}
      </main>
    </div>
  );
}
