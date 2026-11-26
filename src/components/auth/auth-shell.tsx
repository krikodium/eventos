import type { ReactNode } from "react";
import { LogoMark } from "@/components/ui/logo";

type AuthShellProps = {
  eyebrow: string;
  title: string;
  description: string;
  sideEyebrow: string;
  sideTitle: string;
  sideDescription: string;
  children: ReactNode;
};

export function AuthShell({
  eyebrow,
  title,
  description,
  sideEyebrow,
  sideTitle,
  sideDescription,
  children,
}: AuthShellProps) {
  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[minmax(400px,0.86fr)_1.14fr]">
      <section className="relative hidden overflow-hidden border-r border-border-subtle bg-accent-50 p-12 text-neutral-900 lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-accent-200/40 blur-3xl" />
        <div className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-accent-100/60 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <LogoMark className="h-11 w-11 text-accent-600" />
          <div>
            <p className="text-sm font-semibold tracking-[0.18em]">CARADONTI</p>
            <p className="text-xs text-neutral-500">Gestión de eventos</p>
          </div>
        </div>
        <div className="relative max-w-xl">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-accent-600">{sideEyebrow}</p>
          <h1 className="text-4xl font-medium leading-tight tracking-tight xl:text-5xl">{sideTitle}</h1>
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-neutral-500">{sideDescription}</p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {["Eventos", "Finanzas", "Equipo"].map((item) => (
              <div key={item} className="rounded-xl border border-accent-200/60 bg-white/80 px-4 py-3 text-xs font-medium text-accent-700">
                {item}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-neutral-600">Sistema interno · Acceso protegido</p>
      </section>

      <section className="relative flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent-600 via-accent-400 to-accent-200 lg:hidden" />
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <LogoMark className="h-10 w-10 text-neutral-950" />
            <div><p className="text-sm font-semibold tracking-[0.18em] text-neutral-950">CARADONTI</p><p className="text-xs text-neutral-500">Gestión de eventos</p></div>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-white p-7 shadow-sm sm:p-9">
            <div className="mb-8">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent-600">{eyebrow}</p>
              <h2 className="text-3xl font-medium tracking-tight text-neutral-950">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-500">{description}</p>
            </div>
            {children}
          </div>
          <p className="mt-5 text-center text-xs text-neutral-400">Caradonti · Sistema interno de gestión</p>
        </div>
      </section>
    </main>
  );
}
