import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { validarCabecera } from "@/lib/presupuestos/cabecera";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { totalesDePresupuesto } from "@/lib/presupuestos/totales";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";

/**
 * GET  /api/presupuestos           → todos
 * GET  /api/presupuestos?eventoId=<id> | ?eventoId=libres
 * POST /api/presupuestos           → alta de cabecera (sin líneas: se cargan en el editor)
 */

export async function GET(req: Request) {
  const guarda = await exigirAdmin(req);
  if (!guarda.ok) return guarda.respuesta;

  const filtro = new URL(req.url).searchParams.get("eventoId");
  if (filtro && filtro !== "libres" && !idValido(filtro)) {
    return errorJson("Evento inválido", 400);
  }

  try {
    const presupuestos = await prisma.presupuesto.findMany({
      where: filtro === "libres" ? { eventoId: null } : filtro ? { eventoId: filtro } : {},
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        eventoId: true,
        evento: true,
        cliente: true,
        empresa: true,
        fecha: true,
        presupuestoNro: true,
        totalArs: true,
        totalUsd: true,
        items: true,
        itemsConvertidosAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return NextResponse.json(
      presupuestos.map(({ items, itemsConvertidosAt, totalArs, totalUsd, ...p }) => ({
        ...p,
        totales: totalesDePresupuesto({ totalArs, totalUsd }),
        pendienteConversion: tieneItemsPendientes({ items, itemsConvertidosAt }),
      }))
    );
  } catch (err) {
    console.error("GET /api/presupuestos:", err);
    return errorJson("No se pudieron obtener los presupuestos", 500);
  }
}

export async function POST(req: Request) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  const validacion = validarCabecera(body);
  if (!validacion.ok) return errorJson(validacion.error, 400);

  let eventoId: string | null = null;
  if (body.eventoId !== undefined && body.eventoId !== null && body.eventoId !== "") {
    if (!idValido(body.eventoId)) return errorJson("Evento inválido", 400);
    eventoId = body.eventoId;
  }

  try {
    const creado = await prisma.$transaction(async (tx) => {
      // Solo se vincula si el evento existe: un id inventado da 404, no una FK huérfana.
      let estadoEvento = "BORRADOR";
      if (eventoId) {
        const evento = await tx.evento.findUnique({ where: { id: eventoId }, select: { id: true, estado: true } });
        if (!evento) return null;
        estadoEvento = evento.estado;
      }

      const presupuesto = await tx.presupuesto.create({
        data: {
          ...validacion.datos,
          eventoId,
          estadoEvento,
          // Legado: el total lo calcula el servidor desde las líneas; arranca en 0.
          total: 0,
          items: [],
          // Nada que convertir: un presupuesto nuevo nace en el modelo de sectores.
          itemsConvertidosAt: new Date(),
        },
        select: { id: true, eventoId: true },
      });

      await registrarAuditoria(tx, {
        presupuestoId: presupuesto.id,
        usuarioId: guarda.session.user.id,
        accion: "presupuesto.creado",
        detalle: {
          eventoId,
          evento: validacion.datos.evento,
          cliente: validacion.datos.cliente,
          presupuestoNro: validacion.datos.presupuestoNro ?? null,
        },
      });
      return presupuesto;
    });

    if (!creado) return errorJson("El evento no existe", 404);

    revalidatePath("/presupuestos");
    return NextResponse.json(creado, { status: 201 });
  } catch (err) {
    console.error("POST /api/presupuestos:", err);
    return errorJson("No se pudo crear el presupuesto", 500);
  }
}
