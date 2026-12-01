"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useRef, useState, useTransition, type FormEvent } from "react";
import { Badge } from "@/components/ui/estado-badge";
import type { EstadoTono } from "@/lib/estados";

type TipoAccion = "TAREA" | "PREPARAR_PAGO" | "PAGO_PROGRAMADO";

export type TareaAgendaProgramada = {
  id: string;
  tipo: TipoAccion | "VENCIMIENTO_PROVEEDOR";
  titulo: string;
  fecha: string;
  eventoId: string | null;
  nombreEvento: string | null;
  enlace?: string;
  completada?: boolean;
  puedeEditar?: boolean;
};

const tiposAgenda: Record<TareaAgendaProgramada["tipo"], { label: string; tono: EstadoTono }> = {
  TAREA: { label: "Tarea personal", tono: "neutral" },
  PREPARAR_PAGO: { label: "Preparar pago", tono: "accent" },
  PAGO_PROGRAMADO: { label: "Pago programado", tono: "accent" },
  VENCIMIENTO_PROVEEDOR: { label: "Vencimiento", tono: "warning" },
};

async function errorRespuesta(respuesta: Response, fallback: string) {
  const cuerpo = await respuesta.json().catch(() => null);
  return typeof cuerpo?.error === "string" ? cuerpo.error : fallback;
}

export function AgregarAccionAgenda({ fechaInicial, eventos, puedeCrearTarea, puedeProgramarPago, onGuardada }: {
  fechaInicial: string;
  eventos: { id: string; nombre: string }[];
  puedeCrearTarea: boolean;
  puedeProgramarPago: boolean;
  onGuardada: (fecha: string) => void;
}) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const claveCreacion = useRef<string | null>(null);
  const guardandoRef = useRef(false);
  const tipoInicial = puedeCrearTarea ? "TAREA" : "PAGO_PROGRAMADO";
  const [tipo, setTipo] = useState<TipoAccion>(tipoInicial);
  const [fecha, setFecha] = useState(fechaInicial);
  const [titulo, setTitulo] = useState("");
  const [eventoId, setEventoId] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  function abrir() {
    setTipo(tipoInicial);
    setFecha(fechaInicial);
    setTitulo("");
    setEventoId("");
    setError("");
    claveCreacion.current = null;
    dialogo.current?.showModal();
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guardandoRef.current) return;
    const tituloLimpio = titulo.trim();
    if (!tituloLimpio) {
      setError("Ingresá un título.");
      return;
    }

    guardandoRef.current = true;
    setGuardando(true);
    setError("");

    try {
      claveCreacion.current ??= crypto.randomUUID();
      const respuesta = await fetch("/api/agenda/tareas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, fecha, titulo: tituloLimpio, eventoId: eventoId || null, claveCreacion: claveCreacion.current }),
      });
      if (!respuesta.ok) throw new Error(await errorRespuesta(respuesta, "No se pudo agregar a la agenda."));
      dialogo.current?.close();
      onGuardada(fecha);
    } catch (error) {
      setError(error instanceof Error && !(error instanceof TypeError) ? error.message : "No se pudo guardar. Revisá la conexión y volvé a intentar.");
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  return (
    <>
      <button type="button" onClick={abrir} className="btn btn-primary h-11 gap-1.5 px-4" aria-haspopup="dialog">
        <span aria-hidden="true" className="text-lg leading-none">+</span>
        Agregar a la agenda
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby={`${id}-titulo-dialogo`}
        className="confirm-dialog max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onCancel={(event) => { if (guardandoRef.current) event.preventDefault(); }}
      >
        <form onSubmit={guardar} onChange={() => { claveCreacion.current = null; setError(""); }} className="space-y-4 p-5 sm:p-6" aria-busy={guardando}>
          <h2 id={`${id}-titulo-dialogo`} className="text-lg font-semibold tracking-tight text-neutral-950">Agregar a la agenda</h2>
          <fieldset disabled={guardando} className="min-w-0 space-y-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1.5 text-sm font-medium text-neutral-800">
                Tipo
                <select value={tipo} onChange={(event) => setTipo(event.currentTarget.value as TipoAccion)} className="w-full min-w-0">
                  {puedeCrearTarea && <option value="TAREA">{tiposAgenda.TAREA.label}</option>}
                  {puedeProgramarPago && <option value="PAGO_PROGRAMADO">{tiposAgenda.PAGO_PROGRAMADO.label}</option>}
                  {puedeProgramarPago && <option value="PREPARAR_PAGO">{tiposAgenda.PREPARAR_PAGO.label}</option>}
                </select>
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium text-neutral-800">
                Fecha
                <input type="date" required min="2000-01-01" max="2100-12-31" value={fecha} onChange={(event) => setFecha(event.currentTarget.value)} className="w-full min-w-0" />
              </label>
            </div>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium text-neutral-800">
              Título
              <input type="text" autoFocus required maxLength={120} value={titulo} onChange={(event) => setTitulo(event.currentTarget.value)} className="w-full min-w-0" />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium text-neutral-800">
              Evento relacionado
              <select value={eventoId} onChange={(event) => setEventoId(event.currentTarget.value)} className="w-full min-w-0">
                <option value="">Sin evento</option>
                {eventos.map((evento) => <option key={evento.id} value={evento.id}>{evento.nombre}</option>)}
              </select>
            </label>
          </fieldset>
          {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-100 pt-4">
            <button type="button" onClick={() => dialogo.current?.close()} disabled={guardando} className="btn btn-secondary px-4">Cancelar</button>
            <button type="submit" disabled={guardando} className="btn btn-primary px-4">{guardando ? "Guardando…" : "Guardar"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function FilaAgendaProgramada({ tarea }: { tarea: TareaAgendaProgramada }) {
  const router = useRouter();
  const [pendiente, iniciarTransicion] = useTransition();
  const [completada, actualizarCompletada] = useOptimistic(Boolean(tarea.completada));
  const [error, setError] = useState("");
  const tipo = tiposAgenda[tarea.tipo];
  const enlace = tarea.enlace ?? (tarea.eventoId ? `/eventos/${tarea.eventoId}` : null);
  const puedeEditar = tarea.puedeEditar && tarea.tipo !== "VENCIMIENTO_PROVEEDOR";

  function cambiarEstado(valor: boolean) {
    setError("");
    iniciarTransicion(async () => {
      actualizarCompletada(valor);
      try {
        const respuesta = await fetch(`/api/agenda/tareas/${encodeURIComponent(tarea.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completada: valor }),
        });
        if (!respuesta.ok) throw new Error(await errorRespuesta(respuesta, "No se pudo actualizar el estado."));
        // Después de un await, la actualización tiene que ir en su propia
        // transición: si no, el valor optimista vuelve atrás antes del refresh.
        iniciarTransicion(() => router.refresh());
      } catch (error) {
        setError(error instanceof Error && !(error instanceof TypeError) ? error.message : "No se pudo actualizar el estado. Revisá la conexión.");
      }
    });
  }

  return (
    <li className="rounded-md px-1 py-2.5">
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-sm border border-accent-700" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge tono={tipo.tono}>{tipo.label}</Badge>
            {completada && <span className="text-xs font-medium text-neutral-600">{tarea.tipo === "VENCIMIENTO_PROVEEDOR" ? "Saldado" : "Completada"}</span>}
          </div>
          {enlace ? (
            <Link href={enlace} className={`mt-1 inline-block break-words rounded-sm text-sm font-semibold hover:text-accent-800 hover:underline ${completada ? "text-neutral-600 line-through" : "text-neutral-950"}`}>
              {tarea.titulo}
            </Link>
          ) : (
            <p className={`mt-1 break-words text-sm font-semibold ${completada ? "text-neutral-600 line-through" : "text-neutral-950"}`}>{tarea.titulo}</p>
          )}
          {tarea.nombreEvento && <p className="mt-0.5 break-words text-xs text-neutral-600">{tarea.nombreEvento}</p>}
        </div>
        {puedeEditar && (
          <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-neutral-100" aria-busy={pendiente}>
            <input type="checkbox" checked={completada} disabled={pendiente} onChange={(event) => cambiarEstado(event.currentTarget.checked)} aria-label={`Marcar como completada: ${tarea.titulo}`} />
          </label>
        )}
      </div>
      {error && <p role="alert" className="mt-1 pl-4 text-xs text-rose-800">{error}</p>}
    </li>
  );
}
