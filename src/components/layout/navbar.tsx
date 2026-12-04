"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { LogoMark } from "@/components/ui/logo";
import { IconButton } from "@/components/ui/button";
import { ActionMenu } from "@/components/ui/action-menu";
import { seccionesVisibles } from "@/lib/permisos";

/**
 * Navegación principal.
 * - Escritorio (≥ lg): sidebar fijo de --app-sidebar-w con grupos, usuario y cerrar sesión.
 * - Mobile: barra superior pegajosa de --app-header-h con los accesos principales
 *   (scroll horizontal) y un menú "Más" con administración, usuario y cerrar sesión.
 * Las barras pegajosas de cada página usan `.sticky-below-header` para quedar debajo.
 */

type IconName = "inicio" | "eventos" | "presupuestos" | "caja" | "proveedores" | "utileros" | "reportes" | "usuarios";

type NavItem = { href: string; label: string; icon: IconName; exact?: boolean };

function NavIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    inicio: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5M9 21v-7h6v7" /></>,
    eventos: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /><path d="m9 16 2 2 4-5" /></>,
    presupuestos: <><path d="M6 2h9l5 5v15H6z" /><path d="M14 2v6h6M9 13h8M9 17h6" /></>,
    caja: <><rect x="3" y="7" width="18" height="12" rx="2" /><path d="M3 11h18M16 15h2" /></>,
    proveedores: <><path d="M3 21h18M5 21V8l7-4 7 4v13" /><path d="M9 21v-6h6v6M9 10h.01M15 10h.01" /></>,
    utileros: <><circle cx="9" cy="7" r="4" /><path d="M2.5 21v-2a6.5 6.5 0 0 1 13 0v2M17 11l2 2 3-4" /></>,
    reportes: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
    usuarios: <><path d="M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" /><path d="M3 22a9 9 0 0 1 18 0" /><path d="M18 8h4M20 6v4" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">{paths[name]}</svg>;
}

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${active ? "bg-surface-active text-accent-700" : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"}`}
    >
      <span className={active ? "text-accent-600" : "text-neutral-500 transition-colors group-hover:text-neutral-600"}><NavIcon name={item.icon} /></span>
      <span>{item.label}</span>
    </Link>
  );
}

function LogoutIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /></svg>;
}

export function Navbar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const secciones = seccionesVisibles(session?.user);
  const nombre = session?.user?.name || "Usuario";
  const rol = secciones.usuarios ? "Administrador" : "Empleado";
  const initials = (session?.user?.name || session?.user?.email || "U").split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const salir = () => signOut({ callbackUrl: "/login" });

  const principal: NavItem[] = [
    { href: "/", label: "Inicio", icon: "inicio", exact: true },
    { href: "/eventos", label: "Eventos", icon: "eventos" },
    ...(secciones.presupuestos ? [{ href: "/presupuestos", label: "Presupuestos", icon: "presupuestos" as const }] : []),
    ...(secciones.cajaChica ? [{ href: "/caja-chica", label: "Caja chica", icon: "caja" as const }] : []),
    ...(secciones.finanzas ? [{ href: "/finanzas", label: "Finanzas", icon: "reportes" as const }] : []),
    ...(secciones.reportes ? [{ href: "/reportes", label: "Reportes", icon: "reportes" as const }] : []),
  ];
  const administracion: NavItem[] = [
    ...(secciones.proveedores ? [{ href: "/proveedores", label: "Proveedores", icon: "proveedores" as const }] : []),
    ...(secciones.utileros ? [{ href: "/utileros", label: "Utileros", icon: "utileros" as const }] : []),
    ...(secciones.usuarios ? [{ href: "/usuarios", label: "Usuarios", icon: "usuarios" as const }] : []),
  ];
  const adminActivo = administracion.some((item) => isActive(pathname, item));

  return (
    <>
      <aside className="app-sidebar fixed inset-y-0 left-0 z-40 hidden w-[var(--app-sidebar-w)] flex-col border-r border-border-subtle bg-surface-sidebar text-neutral-800 lg:flex">
        <Link href="/" className="flex h-20 items-center gap-3 border-b border-neutral-100 px-5">
          <LogoMark className="h-9 w-9 shrink-0 text-neutral-900" />
          <span><span className="block text-sm font-semibold tracking-[0.16em] text-neutral-900">CARADONTI</span><span className="mt-0.5 block text-[11px] text-neutral-500">Gestión de eventos</span></span>
        </Link>

        <nav aria-label="Principal" className="flex-1 overflow-y-auto px-3 py-5">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Principal</p>
          <div className="space-y-0.5">
            {principal.map((item) => <SidebarLink key={item.href} item={item} pathname={pathname} />)}
          </div>
          {administracion.length > 0 ? <>
            <div className="my-5 border-t border-neutral-100" />
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Administración</p>
            <div className="space-y-0.5">
              {administracion.map((item) => <SidebarLink key={item.href} item={item} pathname={pathname} />)}
            </div>
          </> : null}
        </nav>

        <div className="border-t border-neutral-100 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-surface-muted p-3">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-100 text-xs font-semibold text-accent-700">{initials}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-neutral-900">{nombre}</p><p className="mt-0.5 text-xs text-neutral-500">{rol}</p></div>
            <IconButton size="md" label="Cerrar sesión" onClick={salir}><LogoutIcon /></IconButton>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-40 w-full border-b border-border-subtle bg-surface-muted/95 backdrop-blur lg:hidden" style={{ height: "var(--app-header-h)" }}>
        <div className="flex h-full items-center gap-1 pl-3 pr-2">
          <LogoMark className="mx-1.5 h-7 w-7 shrink-0 text-neutral-900" />
          <nav aria-label="Principal" className="scroll-x-limpio min-w-0 flex-1 overflow-x-auto">
            <div className="flex w-max items-center gap-0.5 py-1">
              {principal.map((item) => {
                const active = isActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-xl px-3 text-[13px] font-semibold transition-colors ${active ? "bg-surface-active text-accent-700" : "text-neutral-600 hover:bg-neutral-200/60 hover:text-neutral-900"}`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
          <ActionMenu
            label="Más opciones"
            trigger={<>Más<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="m7 10 5 5 5-5" /></svg></>}
            triggerClassName={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3 text-[13px] font-semibold transition-colors ${adminActivo ? "bg-surface-active text-accent-700" : "text-neutral-600 hover:bg-neutral-200/60 hover:text-neutral-900"}`}
            header={<><p className="truncate text-[13px] font-semibold text-neutral-900">{nombre}</p><p className="text-xs text-neutral-500">{rol}</p></>}
            items={[
              ...administracion.map((item) => ({ label: item.label, href: item.href, current: isActive(pathname, item), icon: <NavIcon name={item.icon} /> })),
              ...(administracion.length > 0 ? [{ type: "separator" as const }] : []),
              { label: "Cerrar sesión", onSelect: salir, icon: <LogoutIcon /> },
            ]}
          />
        </div>
      </header>
    </>
  );
}
