import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, estadoEdicion, recalcularTotales } from "@/lib/presupuestos/totales";
import { textoSector } from "@/lib/presupuestos/validar-linea";

type Ctx = { params: Promise<{ sectorId: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { sectorId } = await params;
  if (!idValido(sectorId)) return errorJson("Identificador inválido", 400);

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  const data: { nombre?: string; grupoOpcion?: string | null; elegido?: boolean; orden?: number } = {};
  if ("nombre" in body) {
    const nombre = textoSector(body.nombre);
    if (!nombre) return errorJson("El sector necesita un nombre", 400);
    data.nombre = nombre;
  }
  if ("grupoOpcion" in body) data.grupoOpcion = textoSector(body.grupoOpcion);
  if ("orden" in body) {
    if (!Number.isInteger(body.orden) || (body.orden as number) < 0 || (body.orden as number) > 10_000) {
      return errorJson("Orden inválido", 400);
    }
    data.orden = body.orden as number;
  }
  if ("elegido" in body) {
    if (typeof body.elegido !== "boolean") return errorJson("Valor de elección inválido", 400);
    data.elegido = body.elegido;
  }
  if (Object.keys(data).length === 0) return errorJson("No hay cambios para guardar", 400);

  try {
    const sectorBase = await prisma.presupuestoSector.findUnique({
      where: { id: sectorId },
      select: { presupuestoId: true },
    });
    if (!sectorBase) return errorJson("Sector no encontrado", 404);

    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, sectorBase.presupuestoId))) return null;
      if ((await estadoEdicion(tx, sectorBase.presupuestoId)) === "pendiente") return "pendiente" as const;
      // Releído bajo el lock: pudo cambiar entre la primera lectura y el lock.
      const antes = await tx.presupuestoSector.findUnique({
        where: { id: sectorId },
        select: { presupuestoId: true, nombre: true, grupoOpcion: true, elegido: true, orden: true },
      });
      if (!antes) return null;

      const grupo = data.grupoOpcion !== undefined ? data.grupoOpcion : antes.grupoOpcion;
      // Un sector base no puede quedar "elegido": no es una alternativa.
      if (grupo === null) data.elegido = false;

      // Elegir una alternativa (o mover una ya elegida a otro grupo) desmarca a
      // las demás del grupo: sin esto, dos opciones elegidas sumarían las dos.
      const elegidoFinal = data.elegido ?? antes.elegido;
      if (elegidoFinal && grupo) {
        await tx.presupuestoSector.updateMany({
          where: { presupuestoId: antes.presupuestoId, grupoOpcion: grupo, id: { not: sectorId } },
          data: { elegido: false },
        });
      }

      const sector = await tx.presupuestoSector.update({ where: { id: sectorId }, data });
      await registrarAuditoria(tx, {
        presupuestoId: antes.presupuestoId,
        usuarioId: guarda.session.user.id,
        accion: "sector.editado",
        detalle: { sectorId, antes, cambios: data },
      });
      const totales = await recalcularTotales(tx, antes.presupuestoId);
      const sectores = await tx.presupuestoSector.findMany({
        where: { presupuestoId: antes.presupuestoId },
        select: { id: true, elegido: true },
      });
      return { sector, totales, sectores };
    });

    if (!resultado) return errorJson("Sector no encontrado", 404);
    if (resultado === "pendiente") return errorJson("Convertí el presupuesto viejo antes de editarlo", 409);
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("PATCH sector:", err);
    return errorJson("No se pudo actualizar el sector", 500);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { sectorId } = await params;
  if (!idValido(sectorId)) return errorJson("Identificador inválido", 400);

  try {
    const sectorBase = await prisma.presupuestoSector.findUnique({
      where: { id: sectorId },
      select: { presupuestoId: true },
    });
    if (!sectorBase) return errorJson("Sector no encontrado", 404);

    const totales = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, sectorBase.presupuestoId))) return null;
      if ((await estadoEdicion(tx, sectorBase.presupuestoId)) === "pendiente") return "pendiente" as const;
      const sector = await tx.presupuestoSector.findUnique({
        where: { id: sectorId },
        select: {
          nombre: true,
          grupoOpcion: true,
          lineas: {
            select: { id: true, item: true, cantidad: true, costoUnitario: true, precioUnitario: true, moneda: true },
          },
        },
      });
      if (!sector) return null;

      // Las líneas caen por ON DELETE CASCADE; quedan copiadas en la auditoría.
      await tx.presupuestoSector.delete({ where: { id: sectorId } });
      await registrarAuditoria(tx, {
        presupuestoId: sectorBase.presupuestoId,
        usuarioId: guarda.session.user.id,
        accion: "sector.eliminado",
        detalle: { sectorId, ...sector },
      });
      return recalcularTotales(tx, sectorBase.presupuestoId);
    });

    if (!totales) return errorJson("Sector no encontrado", 404);
    if (totales === "pendiente") return errorJson("Convertí el presupuesto viejo antes de editarlo", 409);
    return NextResponse.json({ ok: true, totales });
  } catch (err) {
    console.error("DELETE sector:", err);
    return errorJson("No se pudo eliminar el sector", 500);
  }
}
