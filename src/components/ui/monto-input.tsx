"use client";

import { useState } from "react";
import { formatMontoInput, normalizarMontoAr } from "@/lib/montos-input";

/**
 * Input de monto para estado numérico (presupuestos, honorarios).
 *
 * Reemplaza a <input type="number"> + parseFloat, donde "45.000" se leía
 * como 45. Guarda el texto tipeado y entrega el número solo cuando es válido;
 * al salir del campo lo muestra formateado ("1.500.000,5").
 */
export function MontoInput({
  value,
  onChange,
  className,
  placeholder = "0",
  ariaLabel,
  id,
}: {
  value: number;
  onChange: (valor: number) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
}) {
  const aTexto = (n: number) => (n ? formatMontoInput(String(n)) : "");
  const [texto, setTexto] = useState(() => aTexto(value));
  const [ultimo, setUltimo] = useState(value);

  // Si el valor cambia desde afuera (cargar otro presupuesto), el texto acompaña.
  if (value !== ultimo) {
    setUltimo(value);
    setTexto(aTexto(value));
  }

  const limpio = texto.trim();
  const invalido = limpio !== "" && !/^0+([.,]0+)?$/.test(limpio) && normalizarMontoAr(limpio) === null;

  return (
    <input
      id={id}
      aria-label={ariaLabel}
      aria-invalid={invalido || undefined}
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={texto}
      className={`text-right tabular-nums ${className ?? ""}`}
      onChange={(e) => {
        const t = e.target.value;
        setTexto(t);
        const n = t.trim() === "" ? 0 : normalizarMontoAr(t);
        if (n !== null) {
          const num = Number(n);
          setUltimo(num);
          onChange(num);
        }
      }}
      onBlur={() => setTexto((t) => formatMontoInput(t))}
    />
  );
}
