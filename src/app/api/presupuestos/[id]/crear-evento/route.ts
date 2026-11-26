import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, recalcularTotales } from "@/lib/presupuestos/totales";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";

type Ctx = { params: Promise<{ id: string }> };

const ESTADOS_INICIALES = ["BORRADOR", "CONFIRMADO", "EN_CURSO"] as const;

/**
 * Convierte un presupuesto libre en evento y los deja vinculados.
 *
 * Si ya tiene evento, devuelve ese (no crea otro por cada click). El total se
 * recalcula en la misma transacción y se copia a `Evento.presupuestoTotal`.
 * Ese campo del evento es solo ARS (Float heredado): la parte USD se informa
 * en la respuesta y se lee con `presupuestoVigenteDeEvento()`; nunca se suma
 * convertida a pesos.
 */
export async function POST(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { id } = await params;
  if (!idValido(id)) return errorJson("Identificador inválido", 400);

  // Body opcional: { estado } del evento a crear.
  const body = (await leerObjeto(req)) ?? {};
  const estado = body.estado ?? "BORRADOR";
  if (typeof estado !== "string" || !(ESTADOS_INICIALES as readonly string[]).includes(estado)) {
    return errorJson("Estado de evento inválido", 400);
  }

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, id))) return { error: "no-existe" as const };
      const p = await tx.presupuesto.findUnique({ where: { id } });
      if (!p) return { error: "no-existe" as const };

      if (p.eventoId) {
        const existente = await tx.evento.findUnique({ where: { id: p.eventoId }, select: { id: true, nombre: true } });
        if (existente) return { evento: existente, creado: false };
      }
      if (tieneItemsPendientes(p)) return { error: "pendiente" as const };

      const totales = await recalcularTotales(tx, id);
      const evento = await tx.evento.create({
        data: {
          nombre: p.evento,
          fecha: p.fecha,
          tipo: "PARTICULAR",
          cliente: p.cliente,
          estado,
          organizadora: p.empresa || null,
          presupuestoTotal: Number(totales.ARS),
          presupuestoNro: p.presupuestoNro || null,
          formaPagoAcordada: p.formaPago || null,
        },
        select: { id: true, nombre: true },
      });
      await tx.presupuesto.update({ where: { id }, data: { eventoId: evento.id, estadoEvento: estado } });
      await registrarAuditoria(tx, {
        presupuestoId: id,
        usuarioId: guarda.session.user.id,
        accion: "presupuesto.evento_creado",
        detalle: { eventoId: evento.id, estado, totales },
      });
      return { evento, creado: true, totales };
    });

    if ("error" in resultado) {
      return resultado.error === "no-existe"
        ? errorJson("Presupuesto no encontrado", 404)
        : errorJson("Convertí el presupuesto viejo a sectores antes de crear el evento", 409);
    }

    revalidatePath("/presupuestos");
    revalidatePath(`/presupuestos/${id}`);
    revalidatePath("/eventos");
    return NextResponse.json(resultado, { status: resultado.creado ? 201 : 200 });
  } catch (err) {
    console.error("POST /api/presupuestos/[id]/crear-evento:", err);
    return errorJson("No se pudo crear el evento desde el presupuesto", 500);
  }
}
