import type { ReactNode } from "react";
import { LogoMark } from "@/components/ui/logo";

export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-8 sm:px-6">
      <div className="w-full max-w-md">
        <header className="mb-5">
          <div className="mb-5 flex items-center gap-3">
            <LogoMark className="h-10 w-10 text-neutral-950" />
            <div>
              <p className="text-sm font-semibold tracking-wider text-neutral-950">CARADONTI</p>
              <p className="text-xs text-neutral-500">Gestión de eventos</p>
            </div>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-950">{title}</h1>
          <p className="mt-2 text-sm text-neutral-500">{description}</p>
        </header>
        <div className="surface p-5 sm:p-7">{children}</div>
      </div>
    </main>
  );
}
