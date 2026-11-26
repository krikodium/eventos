/**
 * Validación de datos de proveedor compartida por alta y edición.
 * Devuelve los campos normalizados o el primer error legible.
 */

export type DatosProveedor = {
  nombre?: string;
  rubroId?: string;
  contacto?: string | null;
  cuit?: string | null;
  razonSocial?: string | null;
};

function textoOpcional(v: unknown, max: number): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

export function validarProveedor(
  body: Record<string, unknown>,
  { parcial }: { parcial: boolean }
): { ok: true; datos: DatosProveedor } | { ok: false; error: string } {
  const datos: DatosProveedor = {};

  if (body.nombre !== undefined || !parcial) {
    const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
    if (!nombre) return { ok: false, error: "El nombre es obligatorio" };
    if (nombre.length > 120) return { ok: false, error: "El nombre admite hasta 120 caracteres" };
    datos.nombre = nombre;
  }
  if (body.rubroId !== undefined || !parcial) {
    if (typeof body.rubroId !== "string" || !body.rubroId) return { ok: false, error: "Elegí un rubro" };
    datos.rubroId = body.rubroId;
  }

  const contacto = textoOpcional(body.contacto, 160);
  if (contacto !== undefined) datos.contacto = contacto;
  const razonSocial = textoOpcional(body.razonSocial, 160);
  if (razonSocial !== undefined) datos.razonSocial = razonSocial;

  const cuit = textoOpcional(body.cuit, 20);
  if (cuit !== undefined) {
    if (cuit !== null) {
      // Se guarda con el formato habitual XX-XXXXXXXX-X; se acepta con o sin guiones.
      const digitos = cuit.replace(/\D/g, "");
      if (digitos.length !== 11) return { ok: false, error: "El CUIT tiene que tener 11 dígitos" };
      datos.cuit = `${digitos.slice(0, 2)}-${digitos.slice(2, 10)}-${digitos.slice(10)}`;
    } else {
      datos.cuit = null;
    }
  }

  return { ok: true, datos };
}
