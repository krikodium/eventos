"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";

/**
 * Selector con búsqueda por tipeo.
 *
 * Teclado:
 * - Escribir filtra (sin tildes ni mayúsculas).
 * - ↑/↓ o Tab/Shift+Tab recorren la lista mientras está abierta.
 * - Enter elige la opción resaltada; Escape cierra sin elegir.
 * - Con la lista cerrada, Tab sale del campo como cualquier input.
 */

export type ComboOption = { value: string; label: string; detail?: string };

export type ComboboxHandle = { focus: () => void };

function normalizar(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

type Props = {
  options: ComboOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  invalid?: boolean;
  /** Se llama después de elegir con Enter, para mover el foco al siguiente campo. */
  onCommit?: () => void;
  emptyLabel?: string;
};

export const Combobox = forwardRef<ComboboxHandle, Props>(function Combobox(
  {
    options,
    value,
    onChange,
    placeholder = "Buscar…",
    id,
    ariaLabel,
    autoFocus,
    invalid,
    onCommit,
    emptyLabel = "Sin coincidencias",
  },
  ref
) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const seleccionada = options.find((o) => o.value === value) ?? null;
  const [query, setQuery] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  // Cerrado, el campo siempre muestra lo elegido (o nada): nunca queda texto
  // suelto que parezca un proveedor elegido sin serlo.
  const texto = abierto ? query : (seleccionada?.label ?? "");

  function abrir() {
    if (abierto) return;
    setQuery(seleccionada?.label ?? "");
    setActivo(0);
    setAbierto(true);
  }

  const filtradas = useMemo(() => {
    const q = normalizar(query);
    if (!q || (seleccionada && query === seleccionada.label)) return options;
    // Primero las que empiezan con lo tipeado, después las que lo contienen.
    const empiezan: ComboOption[] = [];
    const contienen: ComboOption[] = [];
    for (const o of options) {
      const texto = normalizar(`${o.label} ${o.detail ?? ""}`);
      if (normalizar(o.label).startsWith(q)) empiezan.push(o);
      else if (texto.includes(q)) contienen.push(o);
    }
    return [...empiezan, ...contienen];
  }, [options, query, seleccionada]);

  useEffect(() => {
    if (!abierto) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activo}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activo, abierto]);

  function elegir(opcion: ComboOption) {
    onChange(opcion.value);
    setAbierto(false);
  }

  function mover(delta: number) {
    if (filtradas.length === 0) return;
    setActivo((i) => (i + delta + filtradas.length) % filtradas.length);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!abierto) abrir();
      else mover(1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      mover(-1);
      return;
    }
    if (e.key === "Tab" && abierto && filtradas.length > 0) {
      e.preventDefault();
      mover(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key === "Enter") {
      if (abierto && filtradas[activo]) {
        e.preventDefault();
        elegir(filtradas[activo]);
        onCommit?.();
      }
      return;
    }
    if (e.key === "Escape" && abierto) {
      e.preventDefault();
      e.stopPropagation();
      setAbierto(false);
    }
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={abierto}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-activedescendant={abierto && filtradas[activo] ? `${listId}-${activo}` : undefined}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        value={texto}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setActivo(0);
          setAbierto(true);
          if (value) onChange("");
        }}
        onFocus={(e) => e.currentTarget.select()}
        onClick={abrir}
        onBlur={() => setAbierto(false)}
        onKeyDown={onKeyDown}
        className="combo-input pr-9"
      />
      <svg
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
      >
        <path d="m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" />
      </svg>

      {abierto && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-64 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1 shadow-[0_16px_40px_rgba(32,31,29,0.14)]"
        >
          {filtradas.length === 0 ? (
            <li className="px-3 py-2.5 text-[13px] text-neutral-500">{emptyLabel}</li>
          ) : (
            filtradas.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === activo}
                // mousedown evita que el blur del input cierre la lista antes del click.
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(o);
                  onCommit?.();
                }}
                onMouseEnter={() => setActivo(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-[13px] ${
                  i === activo ? "bg-accent-50 text-accent-800" : "text-neutral-700"
                }`}
              >
                <span className="truncate font-medium">{o.label}</span>
                {o.detail && (
                  <span className={`shrink-0 text-[11px] ${i === activo ? "text-accent-600" : "text-neutral-400"}`}>
                    {o.detail}
                  </span>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
});
