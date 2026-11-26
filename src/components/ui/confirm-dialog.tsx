"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Confirmación propia en reemplazo de window.confirm.
 *
 * Uso:
 *   const [confirmar, dialogo] = useConfirm();
 *   if (!(await confirmar({ titulo: "¿Eliminar?", detalle: "…", peligro: true }))) return;
 *   …
 *   return <>{dialogo}…</>;
 *
 * Usa <dialog> nativo: foco atrapado, Escape cierra y el fondo queda inerte.
 */

type Opciones = {
  titulo: string;
  detalle?: string;
  confirmar?: string;
  cancelar?: string | null;
  peligro?: boolean;
};

export function useConfirm(): [(o: Opciones) => Promise<boolean>, React.ReactNode] {
  const [opciones, setOpciones] = useState<Opciones | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirmar = useCallback((o: Opciones) => {
    setOpciones(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const cerrar = useCallback((valor: boolean) => {
    resolver.current?.(valor);
    resolver.current = null;
    setOpciones(null);
  }, []);

  const dialogo = opciones ? <Dialogo opciones={opciones} onCerrar={cerrar} /> : null;
  return [confirmar, dialogo];
}

function Dialogo({ opciones, onCerrar }: { opciones: Opciones; onCerrar: (v: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-titulo"
      onCancel={(e) => {
        e.preventDefault();
        onCerrar(false);
      }}
      onClick={(e) => {
        // Click en el fondo (fuera de la caja) cancela.
        if (e.target === ref.current) onCerrar(false);
      }}
    >
      <div className="confirm-dialog-box">
        <h2 id="confirm-titulo">{opciones.titulo}</h2>
        {opciones.detalle && <p>{opciones.detalle}</p>}
        <div className="confirm-dialog-actions">
          {opciones.cancelar !== null && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCerrar(false)}>
              {opciones.cancelar ?? "Cancelar"}
            </button>
          )}
          <button
            type="button"
            autoFocus
            className={`btn btn-sm ${opciones.peligro ? "btn-danger" : "btn-primary"}`}
            onClick={() => onCerrar(true)}
          >
            {opciones.confirmar ?? "Confirmar"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
