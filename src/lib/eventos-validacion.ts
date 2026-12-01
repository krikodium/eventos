import { ESTADO_EVENTO, TIPO_EVENTO } from "./estados";
import { fechaDesdeInput } from "./fechas";
import { parseMontoOpcional, parseTipoCambioUsd } from "./metodos-pago";

/**
 * Validación de un evento, compartida por alta (POST) y edición (PUT).
 * Antes el alta guardaba solo 6 campos y descartaba en silencio presupuesto,
 * honorarios, organizadora, etc. Ahora ambos caminos aceptan lo mismo.
 */

export type DatosEvento = {
  nombre?: string;
  fecha?: Date;
  fechaFin?: Date | null;
  tipo?: string;
  cliente?: string;
  estado?: string;
  descripcion?: string | null;
  organizadora?: string | null;
  provincia?: string | null;
  localidad?: string | null;
  lugar?: string | null;
  direccion?: string | null;
  seguroBeneficiarios?: string | null;
  seguroContacto?: string | null;
  seguroRequisitos?: string | null;
  presupuestoTotal?: number | null;
  presupuestoNro?: string | null;
  formaPagoAcordada?: string | null;
  honorariosHC?: number | null;
  viaticosArmado?: number | null;
  diasArmado?: number;
  tipoCambioUsd?: number | null;
};

const TEXTOS_OPCIONALES = [
  ["descripcion", 2000],
  ["organizadora", 120],
  ["provincia", 80],
  ["localidad", 120],
  ["presupuestoNro", 40],
  ["formaPagoAcordada", 400],
] as const;

const MONTOS = ["presupuestoTotal", "honorariosHC", "viaticosArmado"] as const;
const TEXTOS_LUGAR_SEGURO = [
  ["lugar", 160, "el lugar"],
  ["direccion", 240, "la dirección"],
  ["seguroBeneficiarios", 2000, "los beneficiarios"],
  ["seguroContacto", 254, "el correo del seguro"],
  ["seguroRequisitos", 4000, "los requisitos de ingreso"],
] as const;

export function validarEvento(
  body: Record<string, unknown>,
  { parcial }: { parcial: boolean }
): { ok: true; datos: DatosEvento } | { ok: false; error: string } {
  const d: DatosEvento = {};
  const presente = (k: string) => body[k] !== undefined;

  for (const [k, etiqueta] of [["nombre", "El nombre"], ["cliente", "El cliente"]] as const) {
    if (presente(k) || !parcial) {
      const v = typeof body[k] === "string" ? (body[k] as string).trim() : "";
      if (!v) return { ok: false, error: `${etiqueta} es obligatorio` };
      if (v.length > 160) return { ok: false, error: `${etiqueta} admite hasta 160 caracteres` };
      d[k] = v;
    }
  }

  if (presente("fecha") || !parcial) {
    const f = fechaDesdeInput(body.fecha);
    if (!f) return { ok: false, error: "La fecha del evento no es válida" };
    d.fecha = f;
  }
  if (presente("fechaFin")) {
    if (body.fechaFin === null || body.fechaFin === "") d.fechaFin = null;
    else {
      const f = fechaDesdeInput(body.fechaFin);
      if (!f) return { ok: false, error: "La fecha de fin no es válida" };
      d.fechaFin = f;
    }
  }
  if (d.fecha && d.fechaFin && d.fechaFin < d.fecha) {
    return { ok: false, error: "La fecha de fin no puede ser anterior a la del evento" };
  }

  if (presente("tipo") || !parcial) {
    if (typeof body.tipo !== "string" || !Object.hasOwn(TIPO_EVENTO, body.tipo)) {
      return { ok: false, error: "Tipo de evento inválido" };
    }
    d.tipo = body.tipo;
  }
  if (presente("estado")) {
    if (typeof body.estado !== "string" || !Object.hasOwn(ESTADO_EVENTO, body.estado)) {
      return { ok: false, error: "Estado de evento inválido" };
    }
    d.estado = body.estado;
  } else if (!parcial) {
    d.estado = "BORRADOR";
  }

  for (const [k, max] of TEXTOS_OPCIONALES) {
    if (!presente(k)) continue;
    const v = body[k];
    if (v === null || v === "") d[k] = null;
    else if (typeof v === "string") d[k] = v.trim().slice(0, max) || null;
    else return { ok: false, error: `Valor inválido en ${k}` };
  }

  for (const [campo, limite, etiqueta] of TEXTOS_LUGAR_SEGURO) {
    if (!presente(campo)) continue;
    const valor = body[campo];
    if (valor !== null && typeof valor !== "string") {
      return { ok: false, error: `Valor inválido en ${etiqueta}` };
    }
    const texto = typeof valor === "string" ? valor.trim() : "";
    if (texto.length > limite) {
      return { ok: false, error: `El límite para ${etiqueta} es de ${limite} caracteres` };
    }
    if (campo === "seguroContacto" && texto && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto)) {
      return { ok: false, error: "El correo del seguro no es válido" };
    }
    d[campo] = texto || null;
  }

  for (const k of MONTOS) {
    const r = parseMontoOpcional(body[k]);
    if (!r.ok) return { ok: false, error: `Monto inválido en ${k}` };
    if (r.valor !== undefined) d[k] = r.valor;
  }

  if (presente("diasArmado")) {
    const valor = body.diasArmado;
    const n = typeof valor === "string" ? Number(valor) : valor;
    if (n !== 1 && n !== 2 && n !== 3) return { ok: false, error: "Los días de armado son 1, 2 o 3" };
    d.diasArmado = n;
  }

  if (presente("tipoCambioUsd")) {
    if (body.tipoCambioUsd === null || body.tipoCambioUsd === "") d.tipoCambioUsd = null;
    else {
      const tc = parseTipoCambioUsd(body.tipoCambioUsd);
      if (tc === null) return { ok: false, error: "El tipo de cambio debe ser un decimal positivo" };
      d.tipoCambioUsd = tc;
    }
  }

  return { ok: true, datos: d };
}
