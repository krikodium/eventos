import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, recalcularTotales } from "@/lib/presupuestos/totales";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";
import { textoSector } from "@/lib/presupuestos/validar-linea";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req);
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  try {
    const existe = await prisma.presupuesto.findUnique({ where: { id }, select: { id: true } });
    if (!existe) return errorJson("Presupuesto no encontrado", 404);

    const sectores = await prisma.presupuestoSector.findMany({
      where: { presupuestoId: id },
      orderBy: { orden: "asc" },
      include: {
        lineas: {
          orderBy: { orden: "asc" },
          include: { proveedor: { select: { id: true, nombre: true } } },
        },
      },
    });
    return NextResponse.json(sectores);
  } catch (err) {
    console.error("GET sectores:", err);
    return errorJson("No se pudieron obtener los sectores", 500);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  const nombre = textoSector(body.nombre);
  if (!nombre) return errorJson("El sector necesita un nombre", 400);
  const grupoOpcion = textoSector(body.grupoOpcion);

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, id))) return { error: "no-existe" as const };

      // Mientras el presupuesto viejo no se convierta, editar crearía un
      // segundo modelo paralelo: primero se convierte.
      const p = await tx.presupuesto.findUnique({
        where: { id },
        select: { items: true, itemsConvertidosAt: true },
      });
      if (p && tieneItemsPendientes(p)) return { error: "pendiente" as const };

      const ultimo = await tx.presupuestoSector.findFirst({
        where: { presupuestoId: id },
        orderBy: { orden: "desc" },
        select: { orden: true },
      });

      const sector = await tx.presupuestoSector.create({
        data: { presupuestoId: id, nombre, grupoOpcion, orden: (ultimo?.orden ?? -1) + 1 },
      });
      await registrarAuditoria(tx, {
        presupuestoId: id,
        usuarioId: guarda.session.user.id,
        accion: "sector.creado",
        detalle: { sectorId: sector.id, nombre, grupoOpcion },
      });
      // Un sector vacío no cambia el total, pero se recalcula igual: es barato
      // y deja el total consistente aunque hubiera quedado desfasado.
      const totales = await recalcularTotales(tx, id);
      return { sector, totales };
    });

    if ("error" in resultado) {
      return resultado.error === "no-existe"
        ? errorJson("Presupuesto no encontrado", 404)
        : errorJson("Este presupuesto tiene ítems del generador viejo: convertilo antes de editarlo", 409);
    }
    return NextResponse.json(
      { sector: { ...resultado.sector, lineas: [] }, totales: resultado.totales },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST sectores:", err);
    return errorJson("No se pudo crear el sector", 500);
  }
}
