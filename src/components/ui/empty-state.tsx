import type { ReactNode } from "react";

/**
 * Estado vacío: qué pasa y qué se puede hacer. Siempre que haya una acción útil, ofrecela.
 *
 *   <EmptyState
 *     title="Todavía no hay eventos"
 *     description="Cargá el primero para empezar a registrar cobros y pagos."
 *     actions={<Button href="/eventos/nuevo">Nuevo evento</Button>}
 *   />
 *
 *   // Dentro de una tabla o una pestaña: versión compacta, alineada a la izquierda.
 *   <EmptyState compact title="Sin pagos a proveedores" />
 *
 * Va dentro de la superficie que estaría ocupando la lista (no en una caja propia).
 */
export function EmptyState({
  title,
  description,
  actions,
  icon,
  compact = false,
  className = "",
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Ícono opcional (svg 20–24px), en gris. */
  icon?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`empty-state ${compact ? "is-compact" : ""} ${className}`}>
      {icon && !compact ? (
        <span aria-hidden="true" className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
          {icon}
        </span>
      ) : null}
      <p className="empty-state-title">{title}</p>
      {description ? <p className="empty-state-text">{description}</p> : null}
      {actions ? <div className="empty-state-actions">{actions}</div> : null}
    </div>
  );
}
