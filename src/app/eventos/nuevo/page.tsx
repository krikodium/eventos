import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { EventoForm } from "@/components/eventos/evento-form";
import { PageHeader } from "@/components/layout/page-header";

export default async function NuevoEventoPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") redirect("/");

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader eyebrow="Eventos" title="Crear nuevo evento" description="Datos generales y comerciales. Al crearlo vas directo al evento para cargarle cobros, pagos y utileros." />
        <EventoForm />
      </main>
    </div>
  );
}
