import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, recalcularTotales, totalesDePresupuesto } from "@/lib/presupuestos/totales";
import { planConversion, tieneItemsPendientes } from "@/lib/presupuestos/legado";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Convierte un presupuesto del generador viejo (`items` JSON) a sectores y
 * líneas.
 *
 * - Idempotente: la guarda es `itemsConvertidosAt`. Bajo el lock de fila del
 *   presupuesto, una segunda llamada (o una concurrente) ve la marca y no
 *   vuelve a crear nada.
 * - Transaccional: sectores, líneas, marca, total y auditoría se escriben
 *   juntos o no se escribe nada.
 * - No borra datos: el JSON original queda intacto en `items`.
 */
export async function POST(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, id))) return null;
      const p = await tx.presupuesto.findUnique({
        where: { id },
        select: {
          items: true,
          itemsConvertidosAt: true,
          honorariosTipo: true,
          honorariosMonto: true,
          honorariosConcepto: true,
          cargasSocialesPct: true,
          impuestosPct: true,
          totalArs: true,
          totalUsd: true,
        },
      });
      if (!p) return null;

      if (!tieneItemsPendientes(p)) {
        return { convertido: false, totales: totalesDePresupuesto(p) };
      }

      const plan = planConversion(p);
      const ultimo = await tx.presupuestoSector.findFirst({
        where: { presupuestoId: id },
        orderBy: { orden: "desc" },
        select: { orden: true },
      });
      let orden = (ultimo?.orden ?? -1) + 1;

      for (const sectorPlan of plan.sectores) {
        const sector = await tx.presupuestoSector.create({
          data: { presupuestoId: id, nombre: sectorPlan.nombre, orden: orden++ },
          select: { id: true },
        });
        await tx.presupuestoLinea.createMany({
          data: sectorPlan.lineas.map((linea, i) => ({
            ...linea,
            presupuestoId: id,
            sectorId: sector.id,
            orden: i,
            moneda: "ARS",
            canalPago: "A_DEFINIR",
          })),
        });
      }

      await tx.presupuesto.update({ where: { id }, data: { itemsConvertidosAt: new Date() } });
      const totales = await recalcularTotales(tx, id);
      await registrarAuditoria(tx, {
        presupuestoId: id,
        usuarioId: guarda.session.user.id,
        accion: "presupuesto.convertido",
        detalle: { ...plan.resumen, sectores: plan.sectores.map((s) => s.nombre), totales },
      });
      return { convertido: true, totales, resumen: plan.resumen };
    });

    if (!resultado) return errorJson("Presupuesto no encontrado", 404);

    revalidatePath("/presupuestos");
    revalidatePath(`/presupuestos/${id}`);
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("POST /api/presupuestos/[id]/convertir:", err);
    return errorJson("No se pudo convertir el presupuesto", 500);
  }
}
