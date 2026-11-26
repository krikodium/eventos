import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { validarCabecera } from "@/lib/presupuestos/cabecera";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, totalesDePresupuesto } from "@/lib/presupuestos/totales";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";

type Ctx = { params: Promise<{ id: string }> };

const CAMPOS_CABECERA = {
  id: true,
  eventoId: true,
  evento: true,
  cliente: true,
  empresa: true,
  fecha: true,
  validez: true,
  presupuestoNro: true,
  formaPago: true,
  totalArs: true,
  totalUsd: true,
  items: true,
  itemsConvertidosAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req);
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  try {
    const p = await prisma.presupuesto.findUnique({ where: { id }, select: CAMPOS_CABECERA });
    if (!p) return errorJson("Presupuesto no encontrado", 404);
    const { items, itemsConvertidosAt, totalArs, totalUsd, ...resto } = p;
    return NextResponse.json({
      ...resto,
      totales: totalesDePresupuesto({ totalArs, totalUsd }),
      pendienteConversion: tieneItemsPendientes({ items, itemsConvertidosAt }),
    });
  } catch (err) {
    console.error("GET /api/presupuestos/[id]:", err);
    return errorJson("No se pudo obtener el presupuesto", 500);
  }
}

/** Edita la cabecera. Los importes no se aceptan acá: salen de las líneas. */
export async function PUT(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  const validacion = validarCabecera(body, { parcial: true });
  if (!validacion.ok) return errorJson(validacion.error, 400);
  if (Object.keys(validacion.datos).length === 0) return errorJson("No hay cambios para guardar", 400);

  try {
    const actualizado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, id))) return null;
      const antes = await tx.presupuesto.findUnique({
        where: { id },
        select: {
          evento: true,
          cliente: true,
          empresa: true,
          fecha: true,
          validez: true,
          presupuestoNro: true,
          formaPago: true,
        },
      });
      const despues = await tx.presupuesto.update({
        where: { id },
        data: validacion.datos,
        select: CAMPOS_CABECERA,
      });
      await registrarAuditoria(tx, {
        presupuestoId: id,
        usuarioId: guarda.session.user.id,
        accion: "presupuesto.editado",
        detalle: { antes, cambios: validacion.datos },
      });
      return despues;
    });

    if (!actualizado) return errorJson("Presupuesto no encontrado", 404);

    revalidatePath("/presupuestos");
    revalidatePath(`/presupuestos/${id}`);
    const { items, itemsConvertidosAt, totalArs, totalUsd, ...resto } = actualizado;
    return NextResponse.json({
      ...resto,
      totales: totalesDePresupuesto({ totalArs, totalUsd }),
      pendienteConversion: tieneItemsPendientes({ items, itemsConvertidosAt }),
    });
  } catch (err) {
    console.error("PUT /api/presupuestos/[id]:", err);
    return errorJson("No se pudo actualizar el presupuesto", 500);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, id))) return "no-existe" as const;
      const p = await tx.presupuesto.findUnique({
        where: { id },
        select: { eventoId: true, evento: true, cliente: true, presupuestoNro: true, totalArs: true, totalUsd: true },
      });
      if (!p) return "no-existe" as const;
      if (p.eventoId !== null) return "vinculado" as const;

      // Las relaciones Cascade eliminan sectores y líneas en la misma operación.
      await tx.presupuesto.delete({ where: { id } });
      await registrarAuditoria(tx, {
        presupuestoId: id,
        usuarioId: guarda.session.user.id,
        accion: "presupuesto.eliminado",
        detalle: {
          evento: p.evento,
          cliente: p.cliente,
          presupuestoNro: p.presupuestoNro,
          totales: totalesDePresupuesto(p),
        },
      });
      return "ok" as const;
    });

    if (resultado === "no-existe") return errorJson("Presupuesto no encontrado", 404);
    if (resultado === "vinculado") {
      return errorJson("No se puede eliminar un presupuesto vinculado a un evento", 409);
    }

    revalidatePath("/presupuestos");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/presupuestos/[id]:", err);
    return errorJson("No se pudo eliminar el presupuesto", 500);
  }
}
