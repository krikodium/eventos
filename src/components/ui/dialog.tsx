"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Diálogo modal sobre <dialog> nativo: el foco queda atrapado adentro, el fondo queda inerte,
 * Escape cierra y al cerrar el foco vuelve al elemento que lo abrió.
 *
 *   const [abierto, setAbierto] = useState(false);
 *   <Button onClick={() => setAbierto(true)}>Editar permisos</Button>
 *   <Dialog
 *     open={abierto}
 *     onClose={() => setAbierto(false)}
 *     title="Permisos de Ana"
 *     description="Qué puede ver y editar."
 *     footer={<>
 *       <Button variant="secondary" size="sm" onClick={() => setAbierto(false)}>Cancelar</Button>
 *       <Button size="sm" onClick={guardar}>Guardar</Button>
 *     </>}
 *   >
 *     …contenido…
 *   </Dialog>
 *
 * Para un "¿Seguro?" usá `useConfirm()` (components/ui/confirm-dialog.tsx), que usa este diálogo.
 * size: sm 420px · md 520px (defecto) · lg 720px.
 */

const WIDTH = { sm: "420px", md: "520px", lg: "720px" } as const;

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  showClose = true,
  dismissible = true,
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Acciones al pie, alineadas a la derecha. */
  footer?: ReactNode;
  size?: keyof typeof WIDTH;
  /** Botón de cerrar (×) arriba a la derecha. */
  showClose?: boolean;
  /** Si es false, ni Escape ni el click en el fondo cierran (ej. mientras guarda). */
  dismissible?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  // Si se desmonta abierto (o se cierra), devolver el foco a quien lo abrió.
  useEffect(() => {
    if (open) return;
    const el = opener.current;
    opener.current = null;
    if (el && el.isConnected) el.focus();
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
      const el = opener.current;
      if (el && el.isConnected) el.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      style={{ "--dialog-w": WIDTH[size] } as React.CSSProperties}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(e) => {
        // Click en el fondo (fuera de la caja) cierra.
        if (dismissible && e.target === ref.current) onClose();
      }}
    >
      {open ? (
        <>
          <div className="dialog-header">
            <div className="min-w-0">
              <h2 id={titleId} className="dialog-title">{title}</h2>
              {description ? <p id={descId} className="dialog-description">{description}</p> : null}
            </div>
            {showClose ? (
              <button type="button" className="icon-btn -mr-2 -mt-1" aria-label="Cerrar" title="Cerrar" onClick={onClose} disabled={!dismissible}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            ) : null}
          </div>
          {children ? <div className="dialog-body">{children}</div> : <div className="pb-5" />}
          {footer ? <div className="dialog-footer">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  );
}
