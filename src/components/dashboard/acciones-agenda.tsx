"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useRef, useState, useTransition, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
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

export function AgregarAccionAgenda({ fechaInicial, eventos, errorEventos, puedeCrearTarea, puedeProgramarPago, onGuardada }: {
  fechaInicial: string;
  eventos: { id: string; nombre: string }[];
  errorEventos: boolean;
  puedeCrearTarea: boolean;
  puedeProgramarPago: boolean;
  onGuardada: (fecha: string) => void;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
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
    setAbierto(true);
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
      setAbierto(false);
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
      <Button onClick={abrir} aria-haspopup="dialog">Agregar a la agenda</Button>
      <Dialog open={abierto} onClose={() => setAbierto(false)} title="Agregar a la agenda"
        dismissible={!guardando} footer={<>
          <Button variant="secondary" onClick={() => setAbierto(false)} disabled={guardando}>Cancelar</Button>
          <Button type="submit" form={id} loading={guardando}>Guardar</Button>
        </>}>
        <form id={id} onSubmit={guardar} onChange={() => { claveCreacion.current = null; setError(""); }} className="space-y-4" aria-busy={guardando}>
          <fieldset disabled={guardando} className="min-w-0 space-y-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label="Tipo">
                <select value={tipo} onChange={(event) => setTipo(event.currentTarget.value as TipoAccion)}>
                  {puedeCrearTarea && <option value="TAREA">{tiposAgenda.TAREA.label}</option>}
                  {puedeProgramarPago && <option value="PAGO_PROGRAMADO">{tiposAgenda.PAGO_PROGRAMADO.label}</option>}
                  {puedeProgramarPago && <option value="PREPARAR_PAGO">{tiposAgenda.PREPARAR_PAGO.label}</option>}
                </select>
              </Field>
              <Field label="Fecha" required>
                <input type="date" min="2000-01-01" max="2100-12-31" value={fecha} onChange={(event) => setFecha(event.currentTarget.value)} />
              </Field>
            </div>
            <Field label="Título" required>
              <input type="text" autoFocus maxLength={120} value={titulo} onChange={(event) => setTitulo(event.currentTarget.value)} />
            </Field>
            <Field label="Evento relacionado">
              <select value={eventoId} disabled={errorEventos} onChange={(event) => setEventoId(event.currentTarget.value)}>
                <option value="">Sin evento</option>
                {eventos.map((evento) => <option key={evento.id} value={evento.id}>{evento.nombre}</option>)}
              </select>
            </Field>
          </fieldset>
          {errorEventos && <Alert tone="danger">No se pudo cargar la lista de eventos para vincular.</Alert>}
          {error && <Alert tone="danger">{error}</Alert>}
        </form>
      </Dialog>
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
      {error && <Alert tone="danger" className="mt-2">{error}</Alert>}
    </li>
  );
}
