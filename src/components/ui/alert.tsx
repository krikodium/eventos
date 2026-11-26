import type { ReactNode } from "react";

/**
 * Mensaje en línea con tono semántico. Reemplaza a `.form-error` y a los avisos ámbar armados a mano.
 *
 *   <Alert tone="danger">No se pudo guardar el pago.</Alert>
 *   <Alert tone="warning" title="3 eventos fuera del total">Tienen pagos en USD sin tipo de cambio.</Alert>
 *   <Alert tone="success">Usuario creado.</Alert>
 *   <Alert tone="info" actions={<Button size="sm" variant="secondary">Ver</Button>}>…</Alert>
 *
 * danger usa role="alert" (se anuncia al aparecer); el resto usa role="status".
 * Usá el tono solo si el estado es real: un dato normal no es "info".
 */

export type AlertTone = "info" | "warning" | "danger" | "success";

const ICON: Record<AlertTone, ReactNode> = {
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  warning: <><path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" /><path d="M12 9.5v4M12 17h.01" /></>,
  danger: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></>,
  success: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12.5 2.5 2.5 4.5-5" /></>,
};

export function Alert({
  tone = "info",
  title,
  children,
  actions,
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`alert alert-${tone} ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-4 w-4 shrink-0 opacity-80">
        {ICON[tone]}
      </svg>
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5" : undefined}>{children}</div> : null}
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}
