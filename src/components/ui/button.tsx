import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

/**
 * Botones del sistema. Reemplazan a `.finance-action*` y a los botones armados con utilidades sueltas.
 *
 *   <Button>Guardar</Button>                                   // primario, 44px
 *   <Button variant="secondary" size="sm">Exportar</Button>    // secundario, 36px
 *   <Button href="/eventos/nuevo">Nuevo evento</Button>        // se renderiza como <Link>
 *   <Button variant="danger" loading={borrando}>Eliminar</Button>
 *   <IconButton label="Editar evento"><EditIcon /></IconButton>
 *
 * Variantes:
 *   primary   → la acción principal de la pantalla (una sola por zona).
 *   secondary → acciones de apoyo (exportar, cancelar, filtros).
 *   ghost     → acciones terciarias dentro de tablas o barras, sin borde.
 *   danger    → acciones destructivas, normalmente dentro de un diálogo de confirmación.
 *
 * Por debajo son las clases `.btn .btn-{variant} .btn-sm`, que se pueden usar directo en un <a> o <label>.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export function buttonClass({
  variant = "primary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", className].filter(Boolean).join(" ");
}

type BaseProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Muestra un spinner y deshabilita el botón. */
  loading?: boolean;
  /** Ícono a la izquierda del texto (svg de 16px). */
  icon?: ReactNode;
  className?: string;
  children?: ReactNode;
};

type ButtonAsButton = BaseProps & Omit<ComponentProps<"button">, keyof BaseProps> & { href?: undefined };
type ButtonAsLink = BaseProps & Omit<ComponentProps<typeof Link>, keyof BaseProps> & { href: ComponentProps<typeof Link>["href"] };

export function Button(props: ButtonAsButton | ButtonAsLink) {
  const { variant = "primary", size = "md", loading = false, icon, className, children, ...rest } = props;
  const cls = buttonClass({ variant, size, className });
  const lead = loading ? <LoadingSpinner className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} /> : icon;

  if (rest.href !== undefined) {
    const linkProps = rest as Omit<ButtonAsLink, keyof BaseProps>;
    return (
      <Link {...linkProps} className={cls} aria-disabled={loading || undefined}>
        {lead}
        {children}
      </Link>
    );
  }

  const { type = "button", disabled, ...buttonProps } = rest as Omit<ButtonAsButton, keyof BaseProps>;
  return (
    <button
      {...buttonProps}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cls}
    >
      {lead}
      {children}
    </button>
  );
}

/**
 * Botón de solo ícono. `label` es obligatorio: se usa como aria-label y como tooltip nativo.
 * Mide 36px (size "sm", por defecto) o 44px (size "md", para barras táctiles).
 */
export function IconButton({
  label,
  size = "sm",
  danger = false,
  className = "",
  type = "button",
  children,
  ...rest
}: Omit<ComponentProps<"button">, "aria-label"> & {
  label: string;
  size?: ButtonSize;
  danger?: boolean;
}) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={rest.title ?? label}
      className={["icon-btn", size === "md" ? "icon-btn-md" : "", danger ? "icon-btn-danger" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}
