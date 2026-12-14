"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SectionHeading } from "@/components/layout/section-heading";
import { ActionMenu } from "@/components/ui/action-menu";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";

type Proveedor = {
  id: string;
  nombre: string;
  rubroId: string;
  rubroNombre: string;
  contacto: string | null;
  cuit: string | null;
  razonSocial: string | null;
  movimientos: number;
};
type Rubro = { id: string; nombre: string; proveedores: number; pagos: number };
type FormProveedor = { nombre: string; rubroId: string; contacto: string; cuit: string; razonSocial: string };

function normalizar(valor: string | null) {
  return valor?.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim() ?? "";
}

async function enviar(url: string, method: string, body?: object) {
  const respuesta = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(data.error ?? "No se pudo completar la operación.");
}

export function ProveedoresManager({
  proveedores,
  rubros,
  puedeEditar,
}: {
  proveedores: Proveedor[];
  rubros: Rubro[];
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [refrescando, actualizar] = useTransition();
  const [confirmar, dialogo] = useConfirm();
  const [vista, setVista] = useState<"proveedores" | "rubros">("proveedores");
  const [busqueda, setBusqueda] = useState("");
  const [proveedorForm, setProveedorForm] = useState<{ original?: Proveedor; datos: FormProveedor } | null>(null);
  const [rubroForm, setRubroForm] = useState<{ id?: string; nombre: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const filtrados = useMemo(() => {
    const consulta = normalizar(busqueda);
    if (!consulta) return proveedores;
    return proveedores.filter((p) =>
      [p.nombre, p.rubroNombre, p.contacto, p.cuit, p.razonSocial].some((valor) => normalizar(valor).includes(consulta))
    );
  }, [proveedores, busqueda]);

  async function ejecutar(accion: () => Promise<void>) {
    if (!puedeEditar) return;
    setOcupado(true);
    setError("");
    try {
      await accion();
      actualizar(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la operación.");
    } finally {
      setOcupado(false);
    }
  }

  function abrirProveedor(proveedor?: Proveedor) {
    setError("");
    setProveedorForm({
      original: proveedor,
      datos: {
        nombre: proveedor?.nombre ?? "",
        rubroId: proveedor?.rubroId ?? rubros[0]?.id ?? "",
        contacto: proveedor?.contacto ?? "",
        cuit: proveedor?.cuit ?? "",
        razonSocial: proveedor?.razonSocial ?? "",
      },
    });
  }

  async function guardarProveedor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proveedorForm) return;
    const { original, datos } = proveedorForm;
    await ejecutar(async () => {
      await enviar(original ? `/api/proveedores/${original.id}` : "/api/proveedores", original ? "PATCH" : "POST", datos);
      setProveedorForm(null);
    });
  }

  async function guardarRubro(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rubroForm) return;
    const { id, nombre } = rubroForm;
    await ejecutar(async () => {
      await enviar(id ? `/api/rubros/${id}` : "/api/rubros", id ? "PATCH" : "POST", { nombre });
      setRubroForm(null);
    });
  }

  async function eliminarProveedor(proveedor: Proveedor) {
    if (await confirmar({
      titulo: `¿Eliminar a ${proveedor.nombre}?`,
      detalle: "Si aparece en presupuestos, esas líneas quedan sin proveedor asignado.",
      confirmar: "Eliminar",
      peligro: true,
    })) await ejecutar(() => enviar(`/api/proveedores/${proveedor.id}`, "DELETE"));
  }

  async function eliminarRubro(rubro: Rubro) {
    if (await confirmar({
      titulo: `¿Eliminar el rubro ${rubro.nombre}?`,
      confirmar: "Eliminar",
      peligro: true,
    })) await ejecutar(() => enviar(`/api/rubros/${rubro.id}`, "DELETE"));
  }

  const bloqueado = ocupado || refrescando;

  return (
    <div className="space-y-5">
      {dialogo}
      <Segmented
        ariaLabel="Catálogo"
        value={vista}
        onChange={(valor) => { setVista(valor); setError(""); }}
        options={[
          { value: "proveedores", label: `Proveedores (${proveedores.length})` },
          { value: "rubros", label: `Rubros (${rubros.length})` },
        ]}
      />
      {error && !proveedorForm && !rubroForm && <Alert tone="danger">{error}</Alert>}

      {vista === "proveedores" ? (
        <section className="space-y-3">
          <SectionHeading title="Proveedores" actions={puedeEditar && (
            rubros.length ? (
              <Button onClick={() => abrirProveedor()} disabled={bloqueado}>Nuevo proveedor</Button>
            ) : (
              <Button variant="secondary" onClick={() => setVista("rubros")}>Configurar rubros</Button>
            )
          )} />
          <input type="search" aria-label="Buscar proveedores" placeholder="Buscar por nombre, rubro, contacto o CUIT" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="max-w-md" />
          <div className="table-wrap is-scroll" role="region" aria-label="Proveedores" tabIndex={0}>
            {filtrados.length === 0 ? (
              <EmptyState compact title={proveedores.length ? "Sin coincidencias" : "Todavía no hay proveedores"} description={proveedores.length ? "Probá con otra búsqueda." : undefined} />
            ) : (
              <table className="table table-stack">
                <thead><tr><th>Proveedor / contacto</th><th>Rubro</th><th className="num">CUIT</th>{puedeEditar && <><th className="num">Movimientos</th><th><span className="sr-only">Acciones</span></th></>}</tr></thead>
                <tbody>
                  {filtrados.map((p) => (
                    <tr key={p.id}>
                      <td data-primary>
                        <span className="cell-main cell-truncate" title={p.nombre}>{p.nombre}</span>
                        {p.razonSocial && <span className="cell-sub cell-truncate" title={p.razonSocial}>{p.razonSocial}</span>}
                        <span className={"cell-sub cell-truncate" + (p.contacto ? "" : " cell-muted")} title={p.contacto ?? undefined}>{p.contacto || "—"}</span>
                      </td>
                      <td data-label="Rubro"><span className={p.rubroNombre ? "cell-truncate" : "cell-muted"} title={p.rubroNombre}>{p.rubroNombre || "—"}</span></td>
                      <td data-label="CUIT" className="num">{p.cuit || <span className="cell-muted">—</span>}</td>
                      {puedeEditar && <>
                        <td data-label="Movimientos" className="num">{p.movimientos || <span className="cell-muted">—</span>}</td>
                        <td className="cell-actions">
                          <ActionMenu label={`Acciones de ${p.nombre}`} triggerClassName="icon-btn icon-btn-md" items={[
                            { label: "Editar", onSelect: () => abrirProveedor(p), disabled: bloqueado },
                            {
                              label: p.movimientos > 0 ? "Eliminar (tiene movimientos)" : "Eliminar",
                              onSelect: () => eliminarProveedor(p), danger: true, disabled: bloqueado || p.movimientos > 0,
                            },
                          ]} />
                        </td>
                      </>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <SectionHeading title="Rubros" actions={puedeEditar && (
            <Button disabled={bloqueado} onClick={() => setRubroForm({ nombre: "" })}>Nuevo rubro</Button>
          )} />
          <div className="table-wrap is-scroll" role="region" aria-label="Rubros" tabIndex={0}>
            {rubros.length === 0 ? (
              <EmptyState compact title="Todavía no hay rubros" />
            ) : (
              <table className="table table-stack">
                <thead><tr><th>Rubro</th><th className="num">Proveedores</th>{puedeEditar && <><th className="num">Pagos</th><th><span className="sr-only">Acciones</span></th></>}</tr></thead>
                <tbody>
                  {rubros.map((rubro) => {
                    const enUso = rubro.proveedores > 0 || rubro.pagos > 0;
                    return (
                      <tr key={rubro.id}>
                        <td data-primary><span className="cell-main cell-truncate" title={rubro.nombre}>{rubro.nombre}</span></td>
                        <td data-label="Proveedores" className="num">{rubro.proveedores || <span className="cell-muted">—</span>}</td>
                        {puedeEditar && <>
                          <td data-label="Pagos" className="num">{rubro.pagos || <span className="cell-muted">—</span>}</td>
                          <td className="cell-actions">
                            <ActionMenu label={`Acciones de ${rubro.nombre}`} triggerClassName="icon-btn icon-btn-md" items={[
                              { label: "Renombrar", onSelect: () => { setError(""); setRubroForm(rubro); }, disabled: bloqueado },
                              { label: enUso ? "Eliminar (rubro en uso)" : "Eliminar", onSelect: () => eliminarRubro(rubro), danger: true, disabled: bloqueado || enUso },
                            ]} />
                          </td>
                        </>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      <Dialog open={puedeEditar && proveedorForm !== null} title={proveedorForm?.original ? "Editar proveedor" : "Nuevo proveedor"}
        onClose={() => { setProveedorForm(null); setError(""); }} dismissible={!ocupado}
        footer={<>
          <Button variant="secondary" disabled={ocupado} onClick={() => { setProveedorForm(null); setError(""); }}>Cancelar</Button>
          <Button type="submit" form="proveedor-form" loading={ocupado} disabled={!proveedorForm?.datos.nombre.trim() || !proveedorForm?.datos.rubroId}>Guardar proveedor</Button>
        </>}
      >
        {proveedorForm && (
          <form id="proveedor-form" onSubmit={guardarProveedor} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              {([
                ["nombre", "Nombre"],
                ["razonSocial", "Razón social"],
                ["contacto", "Contacto"],
                ["cuit", "CUIT"],
              ] as const).map(([campo, label]) => (
                <Field key={campo} label={label} required={campo === "nombre"}>
                  <input required={campo === "nombre"} value={proveedorForm.datos[campo]} onChange={(e) => setProveedorForm({ ...proveedorForm, datos: { ...proveedorForm.datos, [campo]: e.target.value } })} />
                </Field>
              ))}
              <Field label="Rubro" required>
                <select required value={proveedorForm.datos.rubroId} onChange={(e) => setProveedorForm({ ...proveedorForm, datos: { ...proveedorForm.datos, rubroId: e.target.value } })}>
                  {rubros.map((rubro) => <option key={rubro.id} value={rubro.id}>{rubro.nombre}</option>)}
                </select>
              </Field>
            </div>
            {proveedorForm.original && proveedorForm.original.movimientos > 0 && proveedorForm.original.rubroId !== proveedorForm.datos.rubroId && (
              <Alert tone="warning">Los pagos ya cargados mantienen su rubro.</Alert>
            )}
          </form>
        )}
      </Dialog>

      <Dialog open={puedeEditar && rubroForm !== null} title={rubroForm?.id ? "Renombrar rubro" : "Nuevo rubro"}
        onClose={() => { setRubroForm(null); setError(""); }} dismissible={!ocupado}
        footer={<>
          <Button variant="secondary" disabled={ocupado} onClick={() => { setRubroForm(null); setError(""); }}>Cancelar</Button>
          <Button type="submit" form="rubro-form" loading={ocupado} disabled={!rubroForm?.nombre.trim()}>Guardar rubro</Button>
        </>}
      >
        {rubroForm && (
          <form id="rubro-form" onSubmit={guardarRubro} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Nombre" required>
              <input required value={rubroForm.nombre} onChange={(e) => setRubroForm({ ...rubroForm, nombre: e.target.value })} />
            </Field>
          </form>
        )}
      </Dialog>
    </div>
  );
}
