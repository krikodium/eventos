import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { parseMontoOpcional } from "@/lib/metodos-pago";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { metodosPagoUtilero } from "@/lib/utileros-evento";

/**
 * Pagos a un utilero en un evento: anticipo, transferencia y efectivo. SIEMPRE ARS.
 * Permiso: admin o `planillaUtilerosRegistrarPagos` (ver no alcanza para escribir).
 *
 * Si ya existe la fila (evento, utilero), solo se tocan los campos presentes
 * en el body: antes un POST con un solo campo borraba los otros dos.
 */
export async function POST(req: Request) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos, "No tenés permiso para registrar pagos a utileros");
    const body = await leerBodyObjeto(req);
    soloCampos(body, ["eventoId", "utileroId", "anticipo", "montoTransferencia", "montoEfectivo"]);
    const { eventoId, utileroId, anticipo, montoTransferencia, montoEfectivo } = body;
    if (typeof eventoId !== "string" || typeof utileroId !== "string" || !eventoId || !utileroId) {
      throw new ErrorNegocio(400, "Faltan eventoId o utileroId");
    }

    const ant = parseMontoOpcional(anticipo);
    const transf = parseMontoOpcional(montoTransferencia);
    const efect = parseMontoOpcional(montoEfectivo);
    if (!ant.ok || !transf.ok || !efect.ok) throw new ErrorNegocio(400, "Algún monto no es válido");

    const [evento, utilero] = await Promise.all([
      prisma.evento.findUnique({ where: { id: eventoId }, select: { id: true } }),
      prisma.utilero.findUnique({ where: { id: utileroId }, select: { id: true } }),
    ]);
    if (!evento) throw new ErrorNegocio(404, "Evento no encontrado");
    if (!utilero) throw new ErrorNegocio(404, "Utilero no encontrado");

    const resultado = await prisma.$transaction(async (tx) => {
      // Bloquea la fila si existe: dos cargas en paralelo (anticipo y efectivo)
      // no se pisan. Si no existe y se crea en paralelo, el unique da 409.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "UtileroEnEvento" WHERE "eventoId" = ${eventoId} AND "utileroId" = ${utileroId} FOR UPDATE`
      );
      const existing = await tx.utileroEnEvento.findUnique({
        where: { eventoId_utileroId: { eventoId, utileroId } },
      });
      // El anticipo no admite null en la base: borrarlo es volverlo a cero.
      const montos = {
        anticipo: ant.valor !== undefined ? (ant.valor ?? 0) : (existing?.anticipo ?? 0),
        montoTransferencia:
          transf.valor !== undefined ? transf.valor : (existing?.montoTransferencia ?? null),
        montoEfectivo: efect.valor !== undefined ? efect.valor : (existing?.montoEfectivo ?? null),
      };
      const data = { ...montos, ...metodosPagoUtilero(montos) };
      if (existing) {
        const actualizado = await tx.utileroEnEvento.update({ where: { id: existing.id }, data });
        await registrarAuditoria(tx, {
          entidad: "UTILERO_EVENTO",
          entidadId: existing.id,
          eventoId,
          usuarioId: s.usuarioId,
          accion: "EDITAR",
          detalle: { anterior: existing, cambios: data },
        });
        return actualizado;
      }
      const creado = await tx.utileroEnEvento.create({ data: { eventoId, utileroId, ...data } });
      await registrarAuditoria(tx, {
        entidad: "UTILERO_EVENTO",
        entidadId: creado.id,
        eventoId,
        usuarioId: s.usuarioId,
        accion: "CREAR",
        detalle: creado,
      });
      return creado;
    });
    return NextResponse.json(resultado);
  } catch (err) {
    return respuestaError(err, "POST utileros-evento", "Error al guardar el pago del utilero");
  }
}
