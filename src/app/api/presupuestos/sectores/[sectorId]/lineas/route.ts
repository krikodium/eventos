import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, estadoEdicion, recalcularTotales, TotalFueraDeRango } from "@/lib/presupuestos/totales";
import { validarLinea } from "@/lib/presupuestos/validar-linea";

type Ctx = { params: Promise<{ sectorId: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { sectorId } = await params;
  if (!idValido(sectorId)) return errorJson("Identificador inválido", 400);

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  const validacion = validarLinea(body);
  if (!validacion.ok) return errorJson(validacion.error, 400);

  try {
    // El sector manda el presupuestoId: no se toma del body para que nadie
    // pueda colgar una línea de un presupuesto ajeno.
    const sectorBase = await prisma.presupuestoSector.findUnique({
      where: { id: sectorId },
      select: { presupuestoId: true },
    });
    if (!sectorBase) return errorJson("Sector no encontrado", 404);
    const presupuestoId = sectorBase.presupuestoId;

    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, presupuestoId))) return { error: "sector" as const };
      if ((await estadoEdicion(tx, presupuestoId)) === "pendiente") return { error: "pendiente" as const };
      const sector = await tx.presupuestoSector.findUnique({ where: { id: sectorId }, select: { id: true } });
      if (!sector) return { error: "sector" as const };

      if (validacion.linea.proveedorId) {
        const proveedor = await tx.proveedorEvento.findUnique({
          where: { id: validacion.linea.proveedorId },
          select: { id: true },
        });
        if (!proveedor) return { error: "proveedor" as const };
      }

      const ultimo = await tx.presupuestoLinea.findFirst({
        where: { sectorId },
        orderBy: { orden: "desc" },
        select: { orden: true },
      });

      const linea = await tx.presupuestoLinea.create({
        data: {
          ...validacion.linea,
          presupuestoId,
          sectorId,
          orden: (ultimo?.orden ?? -1) + 1,
        },
        include: { proveedor: { select: { id: true, nombre: true } } },
      });
      await registrarAuditoria(tx, {
        presupuestoId,
        usuarioId: guarda.session.user.id,
        accion: "linea.creada",
        detalle: { lineaId: linea.id, sectorId, ...validacion.linea },
      });
      const totales = await recalcularTotales(tx, presupuestoId);
      return { linea, totales };
    });

    if ("error" in resultado) {
      if (resultado.error === "proveedor") return errorJson("Proveedor inexistente", 400);
      if (resultado.error === "pendiente") return errorJson("Convertí el presupuesto viejo antes de editarlo", 409);
      return errorJson("Sector no encontrado", 404);
    }
    return NextResponse.json(resultado, { status: 201 });
  } catch (err) {
    if (err instanceof TotalFueraDeRango) return errorJson(err.message, 400);
    console.error("POST linea:", err);
    return errorJson("No se pudo crear la línea", 500);
  }
}
