"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatMonto, formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";

/**
 * Planilla de utileros del evento: una fila por utilero, una columna por
 * tarea, total y (con permiso) cómo se le paga.
 *
 * El alta de tareas se hace desde el formulario de carga de la sección; acá
 * se consulta y se corrigen montos en línea. El total suma TODAS las tareas
 * del utilero, igual que la rendición: antes "Día de evento" no entraba.
 */

type DiaUtilero = {
  id: string;
  tipo?: string;
  dias: number;
  monto: number;
  utileroId: string;
  utilero: { id: string; nombre: string };
};

type UtileroEnEvento = {
  id: string;
  utileroId: string;
  anticipo: number;
  montoTransferencia: number | null;
  montoEfectivo: number | null;
};

type Props = {
  eventoId: string;
  fecha: Date;
  diasArmado?: number;
  diasUtileros: DiaUtilero[];
  utilerosEnEvento: UtileroEnEvento[];
  puedeEditarDiasArmado: boolean;
  puedeEditarMontosTarea: boolean;
  puedeVerColumnasPago: boolean;
  onDiasArmadoChange?: (dias: number) => void;
};

type Columna = { tipo: string; label: string; offsetDias: number };

const fmt = (n: number) => formatMonto(n, "ARS");

function columnasTareas(diasArmado: number, presentes: Set<string>): Columna[] {
  const armado: Columna[] =
    diasArmado >= 2 || presentes.has("ARMADO_2")
      ? [
          { tipo: "ARMADO_1", label: "Armado 1", offsetDias: -2 },
          { tipo: "ARMADO_2", label: "Armado 2", offsetDias: -1 },
        ]
      : [{ tipo: "ARMADO_1", label: "Armado", offsetDias: -1 }];
  return [
    ...armado,
    { tipo: "GUARDIA", label: "Guardia", offsetDias: 0 },
    { tipo: "EVENTO", label: "Día evento", offsetDias: 0 },
    { tipo: "DESARME_EVENTO", label: "Des. evento", offsetDias: 1 },
    { tipo: "DESARME_DEPO", label: "Des. depósito", offsetDias: 2 },
  ];
}

async function enviar(url: string, method: string, body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "No se pudo guardar");
}

export function PlanillaUtileros({
  eventoId,
  fecha,
  diasArmado = 2,
  diasUtileros,
  utilerosEnEvento,
  puedeEditarDiasArmado,
  puedeEditarMontosTarea,
  puedeVerColumnasPago,
  onDiasArmadoChange,
}: Props) {
  const router = useRouter();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const fechaEvento = new Date(fecha);
  const diaRelativo = (offset: number) => {
    const d = new Date(fechaEvento);
    d.setDate(d.getDate() + offset);
    return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
  };

  const columnas = columnasTareas(diasArmado, new Set(diasUtileros.map((d) => d.tipo ?? "EVENTO")));
  const utileros = Array.from(new Map(diasUtileros.map((d) => [d.utileroId, d.utilero])).values()).sort((a, b) =>
    a.nombre.localeCompare(b.nombre)
  );

  /** Tarea del utilero; "ARMADO" (variante vieja) se muestra como Armado 1. */
  const tarea = (utileroId: string, tipo: string) =>
    diasUtileros.find((d) => d.utileroId === utileroId && (d.tipo ?? "EVENTO") === tipo) ??
    (tipo === "ARMADO_1" ? diasUtileros.find((d) => d.utileroId === utileroId && d.tipo === "ARMADO") : undefined);

  const totalUtilero = (utileroId: string) =>
    diasUtileros.filter((d) => d.utileroId === utileroId).reduce((s, d) => s + d.monto, 0);
  const pago = (utileroId: string) => utilerosEnEvento.find((u) => u.utileroId === utileroId);

  async function guardar(accion: () => Promise<void>) {
    setGuardando(true);
    setError("");
    try {
      await accion();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  const guardarTarea = (utileroId: string, tipo: string, monto: string) =>
    guardar(async () => {
      const existente = tarea(utileroId, tipo);
      if (existente) await enviar(`/api/dias-utilero/${existente.id}`, "PATCH", { monto });
      else await enviar("/api/dias-utilero", "POST", { eventoId, utileroId, tipo, dias: 1, monto });
    });

  const guardarPago = (utileroId: string, campo: "anticipo" | "montoTransferencia", monto: string) =>
    guardar(async () => {
      const ue = pago(utileroId);
      if (ue) await enviar(`/api/utileros-evento/${ue.id}`, "PATCH", { [campo]: monto });
      else await enviar("/api/utileros-evento", "POST", { eventoId, utileroId, [campo]: monto });
    });

  const totalGeneral = diasUtileros.reduce((s, d) => s + d.monto, 0);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white" aria-labelledby="planilla-titulo">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
        <div>
          <h2 id="planilla-titulo" className="text-[15px] font-semibold text-neutral-900">Planilla de utileros</h2>
          <p className="mt-0.5 text-[12.5px] text-neutral-500">
            {puedeEditarMontosTarea ? "Hacé click en un monto para corregirlo. Enter guarda, Escape cancela." : "Montos por tarea y total por utilero."}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] text-neutral-600">Días de armado</span>
          {puedeEditarDiasArmado && onDiasArmadoChange ? (
            <div className="segmented segmented-sm" role="radiogroup" aria-label="Días de armado">
              {[1, 2].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={diasArmado === n}
                  className={diasArmado === n ? "is-active" : undefined}
                  onClick={() => onDiasArmadoChange(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <strong className="text-[13px] text-neutral-900">{diasArmado}</strong>
          )}
        </div>
      </header>

      {error && <p role="alert" className="border-b border-rose-100 bg-rose-50 px-5 py-2.5 text-[13px] text-rose-700">{error}</p>}

      {utileros.length === 0 ? (
        <p className="empty">Todavía no hay tareas de utileros. Cargalas con el formulario de arriba.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table planilla">
            <thead>
              <tr>
                <th>Utilero</th>
                {columnas.map((c) => (
                  <th key={c.tipo} className="text-right">
                    {c.label}
                    <span className="block text-[10px] font-medium normal-case tracking-normal text-neutral-400">
                      {diaRelativo(c.offsetDias)}
                    </span>
                  </th>
                ))}
                <th className="text-right">Total</th>
                {puedeVerColumnasPago && (
                  <>
                    <th className="text-right planilla-pago">Anticipo</th>
                    <th className="text-right planilla-pago">Transferencia</th>
                    <th className="text-right planilla-pago">Efectivo a pagar</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {utileros.map((u) => {
                const total = totalUtilero(u.id);
                const ue = pago(u.id);
                const efectivo = Math.max(0, total - (ue?.anticipo ?? 0) - (ue?.montoTransferencia ?? 0));
                return (
                  <tr key={u.id}>
                    <td className="font-medium text-neutral-900">{u.nombre}</td>
                    {columnas.map((c) => (
                      <td key={c.tipo} className="text-right">
                        <CeldaMonto
                          valor={tarea(u.id, c.tipo)?.monto ?? 0}
                          editable={puedeEditarMontosTarea && !guardando}
                          etiqueta={`${c.label} de ${u.nombre}`}
                          onGuardar={(m) => guardarTarea(u.id, c.tipo, m)}
                          onError={setError}
                        />
                      </td>
                    ))}
                    <td className="text-right font-semibold tabular-nums text-neutral-900">{fmt(total)}</td>
                    {puedeVerColumnasPago && (
                      <>
                        <td className="text-right planilla-pago">
                          <CeldaMonto
                            valor={ue?.anticipo ?? 0}
                            editable={!guardando}
                            etiqueta={`Anticipo de ${u.nombre}`}
                            onGuardar={(m) => guardarPago(u.id, "anticipo", m)}
                            onError={setError}
                          />
                        </td>
                        <td className="text-right planilla-pago">
                          <CeldaMonto
                            valor={ue?.montoTransferencia ?? 0}
                            editable={!guardando}
                            etiqueta={`Transferencia a ${u.nombre}`}
                            onGuardar={(m) => guardarPago(u.id, "montoTransferencia", m)}
                            onError={setError}
                          />
                        </td>
                        <td className="text-right font-semibold tabular-nums planilla-pago">{fmt(efectivo)}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-semibold text-neutral-900">Total</td>
                {columnas.map((c) => {
                  const suma = utileros.reduce((s, u) => s + (tarea(u.id, c.tipo)?.monto ?? 0), 0);
                  return (
                    <td key={c.tipo} className="text-right tabular-nums">
                      {suma ? fmt(suma) : <span className="text-neutral-300">—</span>}
                    </td>
                  );
                })}
                <td className="text-right font-semibold tabular-nums text-neutral-900">{fmt(totalGeneral)}</td>
                {puedeVerColumnasPago && <td colSpan={3} className="planilla-pago" />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {guardando && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/50" aria-hidden>
          <LoadingSpinner className="h-6 w-6" />
        </div>
      )}
    </section>
  );
}

/** Monto que se edita en el lugar. Guarda con Enter o al salir; Escape cancela. */
function CeldaMonto({
  valor,
  editable,
  etiqueta,
  onGuardar,
  onError,
}: {
  valor: number;
  editable: boolean;
  etiqueta: string;
  onGuardar: (montoNormalizado: string) => void;
  onError: (mensaje: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");

  if (!editando) {
    const contenido = valor ? fmt(valor) : <span className="text-neutral-300">—</span>;
    return editable ? (
      <button
        type="button"
        aria-label={`Editar ${etiqueta}`}
        onClick={() => {
          setTexto(valor ? formatMontoInput(String(valor)) : "");
          setEditando(true);
        }}
        className="planilla-celda"
      >
        {contenido}
      </button>
    ) : (
      <span className="tabular-nums">{contenido}</span>
    );
  }

  function confirmar() {
    setEditando(false);
    const limpio = texto.trim();
    const normalizado = limpio === "" ? "0" : /^0+([.,]0+)?$/.test(limpio) ? "0" : normalizarMontoAr(limpio);
    if (normalizado === null) {
      onError(`${etiqueta}: el monto no es válido.`);
      return;
    }
    if (Number(normalizado) === valor) return;
    onGuardar(normalizado);
  }

  return (
    <input
      autoFocus
      aria-label={etiqueta}
      inputMode="decimal"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") setEditando(false);
      }}
      className="planilla-input"
    />
  );
}
