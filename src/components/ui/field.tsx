import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

/**
 * Campo de formulario: etiqueta + control + ayuda + error. Unifica `.label`, `.field-label` y `.finance-label`.
 *
 *   <Field label="Cliente" hint="Como figura en la factura">
 *     <input name="cliente" />
 *   </Field>
 *
 *   <Field label="Monto" error={errores.monto} className="field-narrow">
 *     <MontoInput … />
 *   </Field>
 *
 * Si el hijo es un único elemento, Field le agrega `id` (si no tiene), `aria-describedby` y
 * `aria-invalid` cuando hay error. Si el control es compuesto, pasá `id` y ponelo vos en el control.
 * `className` va al contenedor: sirve para `.field-grow` / `.field-narrow` dentro de `.registro-row`.
 */
export function Field({
  label,
  hint,
  error,
  id,
  required = false,
  className = "",
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const autoId = useId();
  const child = isValidElement(children) ? (children as ReactElement<Record<string, unknown>>) : null;
  const controlId = id ?? (child?.props.id as string | undefined) ?? `campo-${autoId}`;
  const hintId = hint ? `${controlId}-ayuda` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [child?.props["aria-describedby"] as string | undefined, hintId, errorId].filter(Boolean).join(" ") || undefined;

  const control = child
    ? cloneElement(child, {
        id: controlId,
        "aria-describedby": describedBy,
        ...(error ? { "aria-invalid": true } : {}),
        ...(required && child.props.required === undefined ? { required: true } : {}),
      })
    : children;

  return (
    <div className={`flex min-w-0 flex-col ${className}`}>
      <label htmlFor={controlId} className="field-label">
        {label}
        {required ? <span aria-hidden="true" className="ml-0.5 text-rose-700">*</span> : null}
      </label>
      {control}
      {hint && !error ? <p id={hintId} className="field-hint">{hint}</p> : null}
      {hint && error ? <p id={hintId} className="sr-only">{hint}</p> : null}
      {error ? <p id={errorId} className="field-error">{error}</p> : null}
    </div>
  );
}
