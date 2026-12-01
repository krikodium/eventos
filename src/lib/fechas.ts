/**
 * Fechas de calendario (sin hora): eventos, cobros, pagos, presupuestos.
 *
 * `new Date("2026-03-14")` es medianoche UTC, que en Argentina (UTC−3) se ve
 * como el 13 de marzo. Una fecha sin hora se guarda al MEDIODÍA UTC: cae el
 * mismo día en cualquier huso de América y Europa.
 */

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" → mediodía UTC; un ISO completo se respeta. null = inválida. */
export function fechaDesdeInput(valor: unknown): Date | null {
  if (typeof valor !== "string" || !valor.trim()) return null;
  const texto = valor.trim();
  const d = SOLO_FECHA.test(texto) ? new Date(`${texto}T12:00:00.000Z`) : new Date(texto);
  if (Number.isNaN(d.getTime())) return null;
  // Date desborda en silencio ("2026-02-30" → 2 de marzo): se rechaza.
  if (SOLO_FECHA.test(texto) && d.toISOString().slice(0, 10) !== texto) return null;
  const anio = d.getUTCFullYear();
  return anio >= 2000 && anio <= 2100 ? d : null;
}

/** Fecha de hoy en el huso del navegador, en formato de <input type="date">. */
export function hoyInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Fecha límite opcional: null/undefined/vacío borran; otros tipos se rechazan. */
export function validarFechaLimite(valor: unknown): { ok: true; fecha: Date | null } | { ok: false } {
  if (valor === null || valor === undefined || valor === "") return { ok: true, fecha: null };
  if (typeof valor !== "string" || !SOLO_FECHA.test(valor)) return { ok: false };
  const fecha = fechaDesdeInput(valor);
  return fecha ? { ok: true, fecha } : { ok: false };
}

/**
 * Día de calendario en Argentina ("YYYY-MM-DD").
 * Las fechas sin hora se guardan hoy al mediodía UTC (ver lib/fechas.ts), pero
 * los registros viejos quedaron a medianoche UTC exacta: leídos en hora
 * argentina caerían el día anterior. Esos se toman por su fecha UTC.
 */
export function fechaArgentina(fecha: Date): string {
  if (fecha.getUTCHours() === 0 && fecha.getUTCMinutes() === 0 && fecha.getUTCSeconds() === 0 && fecha.getUTCMilliseconds() === 0) {
    return fecha.toISOString().slice(0, 10);
  }
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}
