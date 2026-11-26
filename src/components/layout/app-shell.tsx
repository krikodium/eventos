import type { ReactNode } from "react";
import { Navbar } from "@/components/layout/navbar";

/**
 * Estructura de toda página con navegación: fondo, <Navbar /> y un <main> con el ancho único de la app
 * (centrado a la derecha del sidebar, máximo --app-max-w) y el padding estándar.
 *
 *   export default async function Page() {
 *     return (
 *       <AppShell>
 *         <PageHeader … />
 *         …
 *       </AppShell>
 *     );
 *   }
 *
 * Reemplaza al patrón `<div className="min-h-screen bg-background"><Navbar /><main className="mx-auto max-w-7xl …">`.
 * No pongas `max-w-*` ni `mx-auto` en el contenido: el ancho lo decide el shell.
 */
export function AppShell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className={`app-main px-4 pt-6 pb-12 sm:px-6 lg:pt-10 ${className}`}>{children}</main>
    </div>
  );
}
