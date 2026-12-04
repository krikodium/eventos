import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { EventoForm } from "@/components/eventos/evento-form";
import { PageHeader } from "@/components/layout/page-header";

export default async function NuevoEventoPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") redirect("/");

  return (
    <AppShell>
      <PageHeader eyebrow="Eventos" title="Crear nuevo evento" description="Datos generales y comerciales. Al crearlo vas directo al evento para cargarle cobros, pagos y utileros." />
      <EventoForm />
    </AppShell>
  );
}
