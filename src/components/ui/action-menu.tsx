"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Menú de acciones (por fila de tabla, o "Más" en barras). Accesible por teclado:
 * Enter/Espacio/↓ abre y enfoca el primer ítem, ↑/↓/Inicio/Fin recorren, Escape cierra
 * y devuelve el foco al botón, Tab cierra y sigue. Click afuera cierra.
 *
 *   <ActionMenu
 *     label="Acciones de Casamiento Pérez"
 *     items={[
 *       { label: "Ver detalle", href: `/eventos/${id}` },
 *       { label: "Duplicar", onSelect: duplicar },
 *       { type: "separator" },
 *       { label: "Eliminar", onSelect: eliminar, danger: true },
 *     ]}
 *   />
 *
 * Por defecto el disparador es un IconButton "⋯" de 36px con `label` como aria-label.
 * Para otro disparador pasá `trigger` (contenido del botón, ej. "Más") y `triggerClassName`.
 * El menú se posiciona `fixed`, así que no lo recortan los `overflow-x-auto` de las tablas.
 */

export type ActionMenuItem =
  | {
      type?: "item";
      label: string;
      onSelect?: () => void;
      href?: string;
      icon?: ReactNode;
      danger?: boolean;
      disabled?: boolean;
      /** Marca el ítem como la página actual (navegación). */
      current?: boolean;
    }
  | { type: "separator" };

export function ActionMenu({
  label,
  items,
  trigger,
  triggerClassName,
  header,
  align = "end",
}: {
  /** Nombre accesible del botón disparador. */
  label: string;
  items: ActionMenuItem[];
  trigger?: ReactNode;
  triggerClassName?: string;
  /** Contenido no interactivo arriba de los ítems (ej. usuario actual). */
  header?: ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const itemEls = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  // Posición: debajo del botón; si no entra, arriba.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = buttonRef.current?.getBoundingClientRect();
      if (!b) return;
      const h = menuRef.current?.offsetHeight ?? 0;
      const below = b.bottom + 4;
      const top = below + h > window.innerHeight - 8 && b.top - h - 4 > 8 ? b.top - h - 4 : below;
      setPos(align === "end" ? { top, right: Math.max(8, window.innerWidth - b.right) } : { top, left: Math.max(8, b.left) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align]);

  // Al abrir, foco en el primer ítem.
  useEffect(() => {
    if (open && pos) itemEls()[0]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pos === null]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, close]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const els = itemEls();
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      els[(i + 1) % els.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      els[(i - 1 + els.length) % els.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      els[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      els[els.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={trigger ? undefined : label}
        title={trigger ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={triggerClassName ?? "icon-btn"}
        onClick={() => {
          setPos(null);
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setPos(null);
            setOpen(true);
          }
        }}
      >
        {trigger ?? (
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-[18px] w-[18px]">
            <circle cx="5" cy="12" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="19" cy="12" r="1.6" />
          </svg>
        )}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className="menu"
          style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left, right: pos?.right, visibility: pos ? "visible" : "hidden" }}
          onKeyDown={onMenuKeyDown}
        >
          {header ? <div className="border-b border-neutral-100 px-3 pt-2 pb-3 mb-1">{header}</div> : null}
          {items.map((item, idx) => {
            if (item.type === "separator") return <div key={`sep-${idx}`} role="separator" className="menu-separator" />;
            const cls = `menu-item ${item.danger ? "is-danger" : ""} ${item.current ? "is-active" : ""}`;
            const content = (
              <>
                {item.icon ? <span aria-hidden="true" className="shrink-0 text-current opacity-70">{item.icon}</span> : null}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </>
            );
            if (item.href && !item.disabled) {
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  role="menuitem"
                  tabIndex={-1}
                  aria-current={item.current ? "page" : undefined}
                  className={cls}
                  onClick={() => close(false)}
                >
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                className={cls}
                onClick={() => {
                  if (item.disabled) return;
                  close();
                  item.onSelect?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
