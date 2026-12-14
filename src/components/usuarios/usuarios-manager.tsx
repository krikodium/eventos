"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { Prisma } from "@prisma/client";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeading } from "@/components/layout/section-heading";
import { ActionMenu } from "@/components/ui/action-menu";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/estado-badge";
import { Field } from "@/components/ui/field";
import {
  PERMISO_KEYS,
  PERMISOS_CONFIGURABLES_EN_ADMIN,
  PRESET_OPERATIVO_EVENTOS,
  permisosLabels,
  resolvePermisos,
  type EventosPermisoKey,
  type EventosPermisos,
} from "@/lib/permisos";

type Usuario = {
  id: string;
  email: string;
  name: string;
  role: string;
  activo: boolean;
  eventosPermisos: Prisma.JsonValue;
  estado: "ACTIVO" | "PENDIENTE" | "VENCIDO" | "SIN_ACCESO";
  accesoTemporalExpiraAt: string | null;
  esActual: boolean;
};

type DatosAcceso = {
  usuario: { email: string; name: string | null };
  accesoTemporal: { clave: string; expiraAt: string };
};

const ACCESO = {
  ACTIVO: "Contraseña personal",
  PENDIENTE: "Activación pendiente",
  VENCIDO: "Clave vencida",
  SIN_ACCESO: "Sin clave",
};

const GRUPOS = ["Navegación", "Presupuestos", "Detalle de evento", "Caja chica", "Pagos a proveedores", "Planilla de utileros"] as const;
const GRUPO_POR_PERMISO: Record<EventosPermisoKey, (typeof GRUPOS)[number]> = {
  navPresupuestos: "Navegación",
  navProveedores: "Navegación",
  navUtilerosCatalogo: "Navegación",
  navReportes: "Navegación",
  verMontosPresupuesto: "Presupuestos",
  eventoVerResumenTarjetas: "Detalle de evento",
  eventoVerGraficoGastos: "Detalle de evento",
  eventoVerDetallePresupuestoCobros: "Detalle de evento",
  eventoVerTabIngresos: "Detalle de evento",
  eventoEditarTipoCambio: "Detalle de evento",
  eventoVerFlujoPesos: "Detalle de evento",
  cajaChicaVer: "Caja chica",
  cajaChicaEditar: "Caja chica",
  cargaCompromisosProveedor: "Pagos a proveedores",
  verMovimientosProveedorDetalle: "Pagos a proveedores",
  registrarPagosProveedorMovimiento: "Pagos a proveedores",
  editarPagosProveedor: "Pagos a proveedores",
  eliminarPagosProveedor: "Pagos a proveedores",
  planillaUtilerosAgregar: "Planilla de utileros",
  planillaUtilerosEditarTareas: "Planilla de utileros",
  planillaUtilerosEditarDiasArmado: "Planilla de utileros",
  planillaUtilerosVerPagosDetalle: "Planilla de utileros",
  planillaUtilerosRegistrarPagos: "Planilla de utileros",
  planillaUtilerosEliminar: "Planilla de utileros",
};
const ETIQUETAS = permisosLabels();

function fechaExpiracion(value: string) {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(value));
}

async function enviar(url: string, method: "POST" | "PATCH", body?: object) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la operación.");
  return data;
}

export function UsuariosManager({ usuarios }: { usuarios: Usuario[] }) {
  const router = useRouter();
  const [refrescando, actualizar] = useTransition();
  const [confirmar, dialogo] = useConfirm();
  const [form, setForm] = useState({ email: "", name: "", role: "EMPLEADO" });
  const [perfilNuevo, setPerfilNuevo] = useState("estandar");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [edicion, setEdicion] = useState<{ usuario: Usuario; inicial: EventosPermisos; permisos: EventosPermisos } | null>(null);
  const [errorPermisos, setErrorPermisos] = useState("");
  const [acceso, setAcceso] = useState<DatosAcceso | null>(null);
  const [copia, setCopia] = useState<"copiada" | "error" | null>(null);

  async function ejecutar(accion: () => Promise<void>, mostrarError = setError) {
    setOcupado(true);
    mostrarError("");
    try {
      await accion();
      actualizar(() => router.refresh());
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : "No se pudo completar la operación.");
    } finally {
      setOcupado(false);
    }
  }

  async function crearUsuario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await ejecutar(async () => {
      const body = form.role !== "ADMIN" && perfilNuevo === "operativo"
        ? { ...form, eventosPermisos: PRESET_OPERATIVO_EVENTOS }
        : form;
      setCopia(null);
      setAcceso(await enviar("/api/usuarios", "POST", body));
      setForm({ email: "", name: "", role: "EMPLEADO" });
      setPerfilNuevo("estandar");
    });
  }

  async function generarAcceso(usuario: Usuario) {
    if (!usuario.activo || usuario.esActual) return;
    if (usuario.estado === "ACTIVO" && !(await confirmar({
      titulo: "¿Restablecer el acceso?",
      detalle: `${usuario.name || usuario.email} tendrá que elegir una contraseña nueva y se cerrarán sus sesiones.`,
      confirmar: "Generar clave",
      peligro: true,
    }))) return;

    await ejecutar(async () => {
      setCopia(null);
      setAcceso(await enviar(`/api/usuarios/${usuario.id}/acceso-temporal`, "POST"));
    });
  }

  async function cambiarEstado(usuario: Usuario) {
    const accion = usuario.activo ? "Desactivar" : "Reactivar";
    const aceptado = await confirmar({
      titulo: `¿${accion} a ${usuario.name || usuario.email}?`,
      detalle: usuario.activo
        ? "Se cerrarán sus sesiones y se bloqueará el inicio de sesión."
        : "Podrá volver a iniciar sesión. Si todavía no tiene contraseña, generá una clave temporal.",
      confirmar: accion,
      peligro: usuario.activo,
    });
    if (aceptado) await ejecutar(() => enviar(`/api/usuarios/${usuario.id}`, "PATCH", { activo: !usuario.activo }));
  }

  async function cambiarRol(usuario: Usuario) {
    const role = usuario.role === "ADMIN" ? "EMPLEADO" : "ADMIN";
    const aceptado = await confirmar({
      titulo: `¿Cambiar el rol de ${usuario.name || usuario.email}?`,
      detalle: `Pasará a ser ${role === "ADMIN" ? "administrador" : "empleado"}. Se cerrarán sus sesiones.`,
      confirmar: "Cambiar rol",
    });
    if (aceptado) await ejecutar(() => enviar(`/api/usuarios/${usuario.id}`, "PATCH", { role }));
  }

  function abrirPermisos(usuario: Usuario) {
    const inicial = resolvePermisos(usuario.role, usuario.eventosPermisos);
    setErrorPermisos("");
    setEdicion({ usuario, inicial, permisos: inicial });
  }

  const clavesEditables: readonly EventosPermisoKey[] = edicion?.usuario.esActual
    ? []
    : edicion?.usuario.role === "ADMIN" ? PERMISOS_CONFIGURABLES_EN_ADMIN : PERMISO_KEYS;
  const cambios = edicion
    ? clavesEditables.filter((clave) => edicion.permisos[clave] !== edicion.inicial[clave])
    : [];

  async function guardarPermisos() {
    if (!edicion || cambios.length === 0) return;
    const { usuario, permisos } = edicion;
    const eventosPermisos = Object.fromEntries(cambios.map((clave) => [clave, permisos[clave]]));
    await ejecutar(async () => {
      await enviar(`/api/usuarios/${usuario.id}`, "PATCH", { eventosPermisos });
      setEdicion(null);
    }, setErrorPermisos);
  }

  async function copiarAcceso() {
    if (!acceso) return;
    const { usuario, accesoTemporal } = acceso;
    const url = `${window.location.origin}/activar`;
    try {
      await navigator.clipboard.writeText(
        `Acceso a Eventos HC\nEmail: ${usuario.email}\nClave temporal: ${accesoTemporal.clave}\nActivar en: ${url}\nVence: ${fechaExpiracion(accesoTemporal.expiraAt)}`
      );
      setCopia("copiada");
    } catch {
      setCopia("error");
    }
  }

  const bloqueado = ocupado || refrescando;

  return (
    <>
      {dialogo}
      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)] xl:items-start">
        <section className="min-w-0 space-y-3">
          <SectionHeading title="Crear usuario" description="Se genera una clave temporal para compartir con el equipo." />
          <form onSubmit={crearUsuario} className="surface space-y-4 p-4 sm:p-5">
            <Field label="Nombre" required>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoComplete="off" />
            </Field>
            <Field label="Email" required>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoComplete="off" />
            </Field>
            <Field label="Rol">
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="EMPLEADO">Empleado</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </Field>
            {form.role === "EMPLEADO" && (
              <Field label="Perfil inicial">
                <select value={perfilNuevo} onChange={(e) => setPerfilNuevo(e.target.value)}>
                  <option value="estandar">Estándar</option>
                  <option value="operativo">Operativo de eventos</option>
                </select>
              </Field>
            )}
            <Button type="submit" disabled={bloqueado} className="w-full">Crear y generar clave</Button>
          </form>
        </section>

        <section className="min-w-0 space-y-3">
          <SectionHeading title="Usuarios registrados" />
          <div className="table-wrap is-scroll" role="region" aria-label="Usuarios registrados" tabIndex={0}>
            {usuarios.length === 0 ? <EmptyState compact title="Todavía no hay usuarios registrados" /> : (
              <table className="table table-stack">
                <thead>
                  <tr><th>Usuario / rol</th><th>Estado y acceso</th><th><span className="sr-only">Acciones</span></th></tr>
                </thead>
                <tbody>
                  {usuarios.map((usuario) => (
                    <tr key={usuario.id}>
                      <td data-primary>
                        <span className="cell-main cell-truncate" title={usuario.name || usuario.email}>{usuario.name || usuario.email}</span>
                        {usuario.name && <span className="cell-sub cell-truncate" title={usuario.email}>{usuario.email}</span>}
                        <span className="cell-sub">{usuario.role === "ADMIN" ? "Administrador" : "Empleado"}</span>
                      </td>
                      <td data-label="Estado y acceso">
                        <div>
                          <Badge tono={usuario.activo ? "success" : "neutral"}>{usuario.activo ? "Activo" : "Inactivo"}</Badge>
                          <span className="cell-sub">{ACCESO[usuario.estado]}</span>
                          {usuario.estado === "PENDIENTE" && usuario.accesoTemporalExpiraAt && (
                            <span className="cell-sub">Vence {fechaExpiracion(usuario.accesoTemporalExpiraAt)}</span>
                          )}
                        </div>
                      </td>
                      <td className="cell-actions">
                        <ActionMenu
                          label={`Acciones de ${usuario.name || usuario.email}`}
                          triggerClassName="icon-btn icon-btn-md"
                          items={[
                            { label: usuario.esActual ? "Ver permisos" : "Editar permisos", onSelect: () => abrirPermisos(usuario), disabled: bloqueado },
                            ...(!usuario.esActual ? [
                              { label: "Cambiar rol", onSelect: () => cambiarRol(usuario), disabled: bloqueado },
                              ...(usuario.activo ? [{
                                label: usuario.estado === "ACTIVO" ? "Restablecer acceso" : "Generar nueva clave",
                                onSelect: () => generarAcceso(usuario),
                                disabled: bloqueado,
                              }] : []),
                              { label: usuario.activo ? "Desactivar" : "Reactivar", onSelect: () => cambiarEstado(usuario), danger: usuario.activo, disabled: bloqueado },
                            ] : []),
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={edicion !== null}
        onClose={() => setEdicion(null)}
        title={`Permisos de ${edicion?.usuario.name || edicion?.usuario.email || ""}`}
        description={edicion?.usuario.esActual
          ? "Otro administrador puede cambiar tu acceso a Finanzas y Reportes."
          : edicion?.usuario.role === "ADMIN" ? "En el rol administrador solo se configura el acceso a Finanzas y Reportes." : undefined}
        size="lg"
        dismissible={!ocupado}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setEdicion(null)} disabled={ocupado}>{edicion?.usuario.esActual ? "Cerrar" : "Cancelar"}</Button>
            {!edicion?.usuario.esActual && <Button onClick={guardarPermisos} loading={ocupado} disabled={!cambios.length}>Guardar permisos</Button>}
          </>
        )}
      >
        {edicion && (
          <div className="space-y-4">
            {errorPermisos && <Alert tone="danger">{errorPermisos}</Alert>}
            {edicion.usuario.role !== "ADMIN" && (
              <Button variant="secondary" disabled={ocupado} onClick={() => setEdicion({ ...edicion, permisos: PRESET_OPERATIVO_EVENTOS })}>
                Aplicar perfil operativo
              </Button>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {GRUPOS.map((grupo) => (
                <fieldset key={grupo} className="min-w-0 border-t border-border-subtle pt-2">
                  <legend className="pr-2 text-sm font-semibold text-neutral-900">{grupo}</legend>
                  {PERMISO_KEYS.filter((clave) => GRUPO_POR_PERMISO[clave] === grupo).map((clave) => (
                    <label key={clave} className="flex min-h-10 items-center gap-2 py-1 text-sm text-neutral-700">
                      <input
                        type="checkbox"
                        checked={edicion.permisos[clave]}
                        disabled={ocupado || !clavesEditables.includes(clave)}
                        onChange={(e) => setEdicion({ ...edicion, permisos: { ...edicion.permisos, [clave]: e.target.checked } })}
                      />
                      <span>
                        {ETIQUETAS[clave]}
                        {clave === "planillaUtilerosRegistrarPagos" && edicion.usuario.role === "EMPLEADO" && (
                          <span className="block text-xs text-neutral-500">El efectivo entregado lo registra un administrador.</span>
                        )}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={acceso !== null}
        onClose={() => setAcceso(null)}
        title="Clave temporal generada"
        description="Guardá la clave antes de cerrar. Se muestra una sola vez."
        footer={(
          <>
            <Button variant="secondary" onClick={() => setAcceso(null)}>Ya guardé la clave</Button>
            <Button onClick={copiarAcceso}>{copia === "copiada" ? "Datos copiados" : "Copiar datos de acceso"}</Button>
          </>
        )}
      >
        {acceso && (
          <div className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div><dt className="field-label">Email</dt><dd className="wrap-anywhere">{acceso.usuario.email}</dd></div>
              <div><dt className="field-label">Clave temporal</dt><dd className="select-all wrap-anywhere font-mono text-lg">{acceso.accesoTemporal.clave}</dd></div>
            </dl>
            <Alert tone="warning">Vence el {fechaExpiracion(acceso.accesoTemporal.expiraAt)}. Compartí la clave para que el usuario la ingrese en <strong>/activar</strong>.</Alert>
            {copia === "error" && <Alert tone="danger">No se pudo copiar. Podés seleccionar la clave y copiarla manualmente.</Alert>}
          </div>
        )}
      </Dialog>
    </>
  );
}
