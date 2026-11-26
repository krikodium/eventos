"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useConfirm } from "@/components/ui/confirm-dialog";

/**
 * Directorio de proveedores y rubros: alta, edición en línea, baja segura.
 * Los datos vienen del servidor; después de cada cambio se refresca la página.
 */

type Proveedor = {
  id: string;
  nombre: string;
  rubroId: string;
  rubroNombre: string;
  contacto: string | null;
  cuit: string | null;
  razonSocial: string | null;
  /** Pagos + cotizaciones: con alguno, no se puede eliminar. */
  movimientos: number;
};
type Rubro = { id: string; nombre: string; proveedores: number; pagos: number };

type FormProveedor = { nombre: string; rubroId: string; contacto: string; cuit: string; razonSocial: string };

const vacio = (rubroId = ""): FormProveedor => ({ nombre: "", rubroId, contacto: "", cuit: "", razonSocial: "" });

function normalizar(v: string | null | undefined) {
  return v?.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim() ?? "";
}

async function enviar(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "No se pudo completar la operación");
  return data;
}

export function ProveedoresManager({ proveedores, rubros }: { proveedores: Proveedor[]; rubros: Rubro[] }) {
  const router = useRouter();
  const [confirmar, dialogo] = useConfirm();
  const [vista, setVista] = useState<"proveedores" | "rubros">("proveedores");
  const [q, setQ] = useState("");
  const [nuevo, setNuevo] = useState<FormProveedor>(() => vacio(rubros[0]?.id));
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<FormProveedor>(vacio());
  const [nuevoRubro, setNuevoRubro] = useState("");
  const [rubroEditando, setRubroEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState("");

  const filtrados = useMemo(() => {
    const nq = normalizar(q);
    if (!nq) return proveedores;
    return proveedores.filter((p) =>
      [p.nombre, p.rubroNombre, p.contacto, p.cuit, p.razonSocial].some((v) => normalizar(v).includes(nq))
    );
  }, [proveedores, q]);

  async function correr(clave: string, accion: () => Promise<void>) {
    setOcupado(clave);
    setError("");
    try {
      await accion();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la operación");
    } finally {
      setOcupado(null);
    }
  }

  const crearProveedor = (e: React.FormEvent) => {
    e.preventDefault();
    void correr("nuevo", async () => {
      await enviar("/api/proveedores", "POST", nuevo);
      setNuevo(vacio(nuevo.rubroId));
    });
  };

  const guardarEdicion = (id: string) =>
    correr(id, async () => {
      await enviar(`/api/proveedores/${id}`, "PATCH", edicion);
      setEditandoId(null);
    });

  async function eliminarProveedor(p: Proveedor) {
    const si = await confirmar({
      titulo: `¿Eliminar a ${p.nombre}?`,
      detalle: "Si aparece en presupuestos, esas líneas quedan sin proveedor asignado.",
      confirmar: "Eliminar",
      peligro: true,
    });
    if (si) await correr(p.id, () => enviar(`/api/proveedores/${p.id}`, "DELETE"));
  }

  const crearRubro = (e: React.FormEvent) => {
    e.preventDefault();
    void correr("rubro-nuevo", async () => {
      await enviar("/api/rubros", "POST", { nombre: nuevoRubro });
      setNuevoRubro("");
    });
  };

  async function eliminarRubro(r: Rubro) {
    const si = await confirmar({ titulo: `¿Eliminar el rubro ${r.nombre}?`, confirmar: "Eliminar", peligro: true });
    if (si) await correr(r.id, () => enviar(`/api/rubros/${r.id}`, "DELETE"));
  }

  return (
    <div className="space-y-5">
      {dialogo}
      <Segmented
        ariaLabel="Sección"
        value={vista}
        onChange={(v) => {
          setVista(v);
          setError("");
        }}
        options={[
          { value: "proveedores", label: `Proveedores (${proveedores.length})` },
          { value: "rubros", label: `Rubros (${rubros.length})` },
        ]}
      />

      {error && <p role="alert" className="form-error">{error}</p>}

      {vista === "proveedores" ? (
        <>
          <form onSubmit={crearProveedor} className="registro" aria-labelledby="prov-nuevo">
            <header className="registro-header">
              <h2 id="prov-nuevo">Nuevo proveedor</h2>
            </header>
            <div className="registro-body">
              <div className="registro-row">
                <CampoTexto id="np-nombre" label="Nombre" grow value={nuevo.nombre} onChange={(v) => setNuevo({ ...nuevo, nombre: v })} placeholder="Ej. Florería del Sur" />
                <div className="field">
                  <label htmlFor="np-rubro" className="field-label">Rubro</label>
                  <select id="np-rubro" value={nuevo.rubroId} onChange={(e) => setNuevo({ ...nuevo, rubroId: e.target.value })}>
                    {rubros.length === 0 && <option value="">Primero creá un rubro</option>}
                    {rubros.map((r) => (
                      <option key={r.id} value={r.id}>{r.nombre}</option>
                    ))}
                  </select>
                </div>
                <CampoTexto id="np-contacto" label="Contacto" value={nuevo.contacto} onChange={(v) => setNuevo({ ...nuevo, contacto: v })} placeholder="Teléfono o email" />
                <CampoTexto id="np-cuit" label="CUIT" narrow value={nuevo.cuit} onChange={(v) => setNuevo({ ...nuevo, cuit: v })} placeholder="30-12345678-9" />
                <CampoTexto id="np-razon" label="Razón social" value={nuevo.razonSocial} onChange={(v) => setNuevo({ ...nuevo, razonSocial: v })} placeholder="Opcional" />
              </div>
            </div>
            <footer className="registro-footer">
              <span className="text-[12px] text-neutral-400">CUIT y razón social son opcionales.</span>
              <button type="submit" className="btn btn-primary h-10" disabled={ocupado === "nuevo" || !nuevo.nombre.trim() || !nuevo.rubroId}>
                {ocupado === "nuevo" && <LoadingSpinner className="h-4 w-4 text-white" />}
                Agregar proveedor
              </button>
            </footer>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              aria-label="Buscar proveedores"
              placeholder="Buscar por nombre, rubro, contacto o CUIT"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="max-w-md"
            />
            <p className="text-[12px] text-neutral-500" aria-live="polite">
              {q ? `${filtrados.length} de ${proveedores.length}` : `${proveedores.length} proveedores`}
            </p>
          </div>

          {filtrados.length === 0 ? (
            <p className="empty rounded-2xl border border-dashed border-neutral-300 bg-white">
              {proveedores.length === 0 ? "Todavía no hay proveedores. Cargá el primero arriba." : "Ningún proveedor coincide con la búsqueda."}
            </p>
          ) : (
            <div className="table-wrap bg-white">
              <table className="table">
                <thead>
                  <tr>
                    <th>Proveedor</th>
                    <th>Rubro</th>
                    <th>Contacto</th>
                    <th>CUIT</th>
                    <th className="text-right">Movimientos</th>
                    <th className="w-40" />
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((p) =>
                    editandoId === p.id ? (
                      <tr key={p.id} className="bg-accent-50/40">
                        <td>
                          <input aria-label="Nombre" value={edicion.nombre} onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })} />
                          <input aria-label="Razón social" placeholder="Razón social" className="mt-1.5" value={edicion.razonSocial} onChange={(e) => setEdicion({ ...edicion, razonSocial: e.target.value })} />
                        </td>
                        <td>
                          <select aria-label="Rubro" value={edicion.rubroId} onChange={(e) => setEdicion({ ...edicion, rubroId: e.target.value })}>
                            {rubros.map((r) => (
                              <option key={r.id} value={r.id}>{r.nombre}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input aria-label="Contacto" value={edicion.contacto} onChange={(e) => setEdicion({ ...edicion, contacto: e.target.value })} />
                        </td>
                        <td>
                          <input aria-label="CUIT" value={edicion.cuit} onChange={(e) => setEdicion({ ...edicion, cuit: e.target.value })} />
                        </td>
                        <td className="text-right tabular-nums">{p.movimientos}</td>
                        <td>
                          <div className="flex justify-end gap-1.5">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditandoId(null)}>
                              Cancelar
                            </button>
                            <button type="button" className="btn btn-primary btn-sm" disabled={ocupado === p.id} onClick={() => guardarEdicion(p.id)}>
                              Guardar
                            </button>
                          </div>
                          {edicion.rubroId !== p.rubroId && p.movimientos > 0 && (
                            <p className="mt-1.5 text-right text-[11px] text-amber-700">Los pagos ya cargados mantienen su rubro.</p>
                          )}
                        </td>
                      </tr>
                    ) : (
                      <tr key={p.id}>
                        <td>
                          <p className="font-medium text-neutral-900">{p.nombre}</p>
                          {p.razonSocial && <p className="text-xs text-neutral-500">{p.razonSocial}</p>}
                        </td>
                        <td>{p.rubroNombre}</td>
                        <td>{p.contacto ?? "—"}</td>
                        <td className="whitespace-nowrap tabular-nums">{p.cuit ?? "—"}</td>
                        <td className="text-right tabular-nums">{p.movimientos}</td>
                        <td>
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                              onClick={() => {
                                setEditandoId(p.id);
                                setEdicion({
                                  nombre: p.nombre,
                                  rubroId: p.rubroId,
                                  contacto: p.contacto ?? "",
                                  cuit: p.cuit ?? "",
                                  razonSocial: p.razonSocial ?? "",
                                });
                              }}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              disabled={p.movimientos > 0 || ocupado === p.id}
                              title={p.movimientos > 0 ? "Tiene pagos o cotizaciones: no se puede eliminar" : undefined}
                              className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
                              onClick={() => eliminarProveedor(p)}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <form onSubmit={crearRubro} className="flex flex-wrap items-end gap-3">
            <CampoTexto id="nr-nombre" label="Nuevo rubro" value={nuevoRubro} onChange={setNuevoRubro} placeholder="Ej. Flores y follaje" />
            <button type="submit" className="btn btn-primary h-[42px]" disabled={!nuevoRubro.trim() || ocupado === "rubro-nuevo"}>
              Agregar rubro
            </button>
          </form>
          {rubros.length === 0 ? (
            <p className="empty rounded-2xl border border-dashed border-neutral-300 bg-white">Todavía no hay rubros.</p>
          ) : (
            <div className="table-wrap bg-white">
              <table className="table">
                <thead>
                  <tr>
                    <th>Rubro</th>
                    <th className="text-right">Proveedores</th>
                    <th className="text-right">Pagos</th>
                    <th className="w-40" />
                  </tr>
                </thead>
                <tbody>
                  {rubros.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {rubroEditando?.id === r.id ? (
                          <input
                            aria-label="Nombre del rubro"
                            autoFocus
                            value={rubroEditando.nombre}
                            onChange={(e) => setRubroEditando({ id: r.id, nombre: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void correr(r.id, async () => {
                                  await enviar(`/api/rubros/${r.id}`, "PATCH", { nombre: rubroEditando.nombre });
                                  setRubroEditando(null);
                                });
                              }
                              if (e.key === "Escape") setRubroEditando(null);
                            }}
                          />
                        ) : (
                          <span className="font-medium text-neutral-900">{r.nombre}</span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{r.proveedores}</td>
                      <td className="text-right tabular-nums">{r.pagos}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          {rubroEditando?.id === r.id ? (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={ocupado === r.id}
                              onClick={() =>
                                correr(r.id, async () => {
                                  await enviar(`/api/rubros/${r.id}`, "PATCH", { nombre: rubroEditando.nombre });
                                  setRubroEditando(null);
                                })
                              }
                            >
                              Guardar
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                              onClick={() => setRubroEditando({ id: r.id, nombre: r.nombre })}
                            >
                              Renombrar
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={r.proveedores > 0 || r.pagos > 0 || ocupado === r.id}
                            title={r.proveedores > 0 || r.pagos > 0 ? "Tiene proveedores o pagos: no se puede eliminar" : undefined}
                            className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
                            onClick={() => eliminarRubro(r)}
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CampoTexto({
  id,
  label,
  value,
  onChange,
  placeholder,
  grow,
  narrow,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  grow?: boolean;
  narrow?: boolean;
}) {
  return (
    <div className={`field ${grow ? "field-grow" : ""} ${narrow ? "field-narrow" : ""}`}>
      <label htmlFor={id} className="field-label">{label}</label>
      <input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
