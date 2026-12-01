import { validarFechaLimite } from "./fechas";
import type { EventosPermisos } from "./permisos";

const TIPOS_TAREA = ["TAREA", "PREPARAR_PAGO", "PAGO_PROGRAMADO"] as const;
export type TipoTareaAgenda = typeof TIPOS_TAREA[number];

type UsuarioAgenda = { id: string; role?: string; permisos?: EventosPermisos };

export function puedeProgramarPago(usuario: UsuarioAgenda): boolean {
  return usuario.role === "ADMIN" || Boolean(usuario.permisos?.registrarPagosProveedorMovimiento);
}

export function puedeEditarTareaAgenda(usuario: UsuarioAgenda, tarea: { tipo: string; creadoPorId: string }): boolean {
  if (tarea.tipo === "TAREA") return usuario.id === tarea.creadoPorId;
  return puedeProgramarPago(usuario) && (usuario.role === "ADMIN" || usuario.id === tarea.creadoPorId);
}

export function esTipoTareaAgenda(tipo: unknown): tipo is TipoTareaAgenda {
  return typeof tipo === "string" && TIPOS_TAREA.some(valor => valor === tipo);
}

export function validarTareaAgenda(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Datos de tarea inválidos" } as const;
  const { tipo, titulo, fecha, eventoId, claveCreacion } = input as Record<string, unknown>;
  if (!esTipoTareaAgenda(tipo)) return { ok: false, error: "Elegí un tipo de tarea válido" } as const;

  const nombre = typeof titulo === "string" ? titulo.trim() : "";
  if (!nombre || nombre.length > 120) return { ok: false, error: "El título debe tener entre 1 y 120 caracteres" } as const;

  const fechaValidada = validarFechaLimite(fecha);
  if (!fechaValidada.ok || !fechaValidada.fecha) return { ok: false, error: "Ingresá una fecha válida" } as const;
  if (eventoId !== undefined && eventoId !== null && (typeof eventoId !== "string" || !eventoId.trim() || eventoId.length > 128)) {
    return { ok: false, error: "El evento indicado no es válido" } as const;
  }
  if (typeof claveCreacion !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(claveCreacion)) {
    return { ok: false, error: "Volvé a abrir el formulario para agendar la tarea" } as const;
  }

  return {
    ok: true, datos: { tipo, titulo: nombre, fecha: fechaValidada.fecha, eventoId: eventoId ?? null, claveCreacion: claveCreacion.toLowerCase() },
  } as const;
}
