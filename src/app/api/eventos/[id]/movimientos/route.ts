import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarLote } from "@/lib/movimientos-lote";
import { ROL_COMPROMISO } from "@/lib/pagos-proveedor-utils";
import { resolvePermisos } from "@/lib/permisos";
import { bloquearEventoParaTareas, ErrorTareaUtilero, guardarTareaUtilero } from "@/lib/tareas-utileros";

/**
 * Carga de varios movimientos de un evento en una sola operación.
 *
 * Todo el lote entra en una transacción: si una fila falla, no queda nada a
 * medio escribir. Los permisos se chequean por tipo de movimiento, no una vez
 * para todo, porque un empleado puede cargar caja pero no ingresos.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const isAdmin = session.user.role === "ADMIN";
  const permisos = session.user.permisos ?? resolvePermisos(session.user.role, null);

  try {
    const { id: eventoId } = await params;
    const evento = await prisma.evento.findUnique({
      where: { id: eventoId },
      select: { id: true },
    });
    if (!evento) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const validacion = validarLote(body?.movimientos);
    if (!validacion.ok) {
      return NextResponse.json(
        {
          error: validacion.fila
            ? `Fila ${validacion.fila}: ${validacion.error}`
            : validacion.error,
          fila: validacion.fila,
        },
        { status: 400 }
      );
    }

    // Permisos por tipo: se verifica ANTES de escribir nada.
    for (const mov of validacion.movimientos) {
      if (mov.tipo === "INGRESO" && !isAdmin) {
        return NextResponse.json(
          { error: "Solo un administrador puede registrar cobros" },
          { status: 403 }
        );
      }
      if (mov.tipo === "PROVEEDOR" && !isAdmin) {
        // Pago y cotización son permisos distintos: no alcanza con uno para cargar el otro.
        const permitido =
          mov.rol === ROL_COMPROMISO
            ? permisos.cargaCompromisosProveedor
            : permisos.registrarPagosProveedorMovimiento;
        if (!permitido) {
          return NextResponse.json(
            {
              error:
                mov.rol === ROL_COMPROMISO
                  ? "No tenés permiso para cargar cotizaciones"
                  : "No tenés permiso para registrar pagos a proveedores",
            },
            { status: 403 }
          );
        }
      }
      if (mov.tipo === "CAJA" && !isAdmin && !permisos.cajaChicaVer) {
        return NextResponse.json(
          { error: "No tenés permiso para cargar caja chica" },
          { status: 403 }
        );
      }
      if (mov.tipo === "UTILERO" && !isAdmin && !permisos.planillaUtilerosAgregar && !permisos.planillaUtilerosEditarTareas) {
        return NextResponse.json(
          { error: "No tenés permiso para cargar utileros" },
          { status: 403 }
        );
      }
    }

    // Las FK se validan contra la base antes de abrir la transacción, para que
    // un id inventado devuelva un error claro y no un fallo de constraint.
    const proveedorIds = [
      ...new Set(
        validacion.movimientos
          .filter((m) => m.tipo === "PROVEEDOR")
          .map((m) => (m as { proveedorId: string }).proveedorId)
      ),
    ];
    // El rubro sale del proveedor en la base, no del cliente: es lo que
    // clasifica el costo en la rendición y no debe poder elegirse a mano.
    const rubroDeProveedor = new Map<string, string>();
    if (proveedorIds.length > 0) {
      const encontrados = await prisma.proveedorEvento.findMany({
        where: { id: { in: proveedorIds } },
        select: { id: true, rubroId: true },
      });
      if (encontrados.length !== proveedorIds.length) {
        return NextResponse.json({ error: "Algún proveedor no existe" }, { status: 400 });
      }
      for (const p of encontrados) rubroDeProveedor.set(p.id, p.rubroId);
    }

    const utileroIds = [
      ...new Set(
        validacion.movimientos
          .filter((m) => m.tipo === "UTILERO")
          .map((m) => (m as { utileroId: string }).utileroId)
      ),
    ];
    if (utileroIds.length > 0) {
      const encontrados = await prisma.utilero.count({ where: { id: { in: utileroIds } } });
      if (encontrados !== utileroIds.length) {
        return NextResponse.json({ error: "Algún utilero no existe" }, { status: 400 });
      }
    }

    // Un pago solo puede imputarse a una cotización DEL MISMO evento: sin esto
    // se podría colgar plata de un compromiso de otro evento.
    const compromisoIds = [
      ...new Set(
        validacion.movimientos
          .filter((m) => m.tipo === "PROVEEDOR" && m.compromisoId)
          .map((m) => (m as { compromisoId: string }).compromisoId)
      ),
    ];
    if (compromisoIds.length > 0) {
      const cotizaciones = await prisma.pagoProveedor.findMany({
        where: { id: { in: compromisoIds }, eventoId, rol: ROL_COMPROMISO },
        select: { id: true, proveedorId: true, metodoPago: true },
      });
      if (cotizaciones.length !== compromisoIds.length) {
        return NextResponse.json(
          { error: "Alguna cotización no pertenece a este evento" },
          { status: 400 }
        );
      }
      // El saldo de una cotización se calcula sumando sus pagos sin convertir:
      // por eso el pago tiene que ser del mismo proveedor y en la misma moneda.
      const porId = new Map(cotizaciones.map((c) => [c.id, c]));
      for (const mov of validacion.movimientos) {
        if (mov.tipo !== "PROVEEDOR" || !mov.compromisoId) continue;
        const c = porId.get(mov.compromisoId)!;
        if (c.proveedorId !== mov.proveedorId) {
          return NextResponse.json(
            { error: "El pago se imputa a una cotización de otro proveedor" },
            { status: 400 }
          );
        }
        if (c.metodoPago.endsWith("_USD") !== mov.metodoPago.endsWith("_USD")) {
          return NextResponse.json(
            { error: "El pago tiene que ser en la misma moneda que la cotización a la que se imputa" },
            { status: 400 }
          );
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      if (utileroIds.length) await bloquearEventoParaTareas(tx, eventoId);
      for (const [indice, mov] of validacion.movimientos.entries()) {
        if (mov.tipo === "INGRESO") {
          await tx.ingreso.create({
            data: {
              eventoId,
              monto: mov.monto,
              metodoPago: mov.metodoPago,
              tipo: mov.tipoIngreso,
              concepto: mov.concepto,
              numeroFactura: mov.numeroFactura,
              tipoCambio: mov.tipoCambio,
              fecha: mov.fecha,
            },
          });
        } else if (mov.tipo === "PROVEEDOR") {
          const pago = await tx.pagoProveedor.create({
            data: {
              eventoId,
              proveedorId: mov.proveedorId,
              rubroId: rubroDeProveedor.get(mov.proveedorId) ?? mov.rubroId,
              monto: mov.monto,
              metodoPago: mov.metodoPago,
              concepto: mov.concepto,
              numeroFactura: mov.numeroFactura,
              tipoCambio: mov.tipoCambio,
              fecha: mov.fecha,
              fechaVencimiento: mov.fechaVencimiento,
              rol: mov.rol,
              compromisoId: mov.compromisoId,
            },
          });
          await tx.pagoProveedorAuditoria.create({ data: {
            pagoId: pago.id, usuarioId: session.user.id, accion: "CREAR",
            detalle: JSON.stringify({ eventoId, monto: String(mov.monto), metodoPago: mov.metodoPago, tipoCambio: mov.tipoCambio, rol: mov.rol, fecha: mov.fecha, fechaVencimiento: mov.fechaVencimiento, compromisoId: mov.compromisoId }),
          } });
        } else if (mov.tipo === "CAJA") {
          await tx.cajaChicaEvento.create({
            data: {
              eventoId,
              monto: mov.monto,
              metodoPago: mov.metodoPago,
              sentido: mov.sentido,
              empleadaEncargada: mov.empleadaEncargada,
              concepto: mov.concepto,
              tipoCambio: mov.tipoCambio,
              fecha: mov.fecha,
            },
          });
        } else {
          try {
            await guardarTareaUtilero(tx, { eventoId, utileroId: mov.utileroId, tipo: mov.tipoTarea },
              { dias: mov.dias, monto: mov.monto }, {
                agregar: isAdmin || permisos.planillaUtilerosAgregar,
                editar: isAdmin || permisos.planillaUtilerosEditarTareas,
                usuarioId: session.user.id,
              });
          } catch (err) {
            if (err instanceof ErrorTareaUtilero) throw new ErrorTareaUtilero(`Fila ${indice + 1}: ${err.message}`, err.status);
            throw err;
          }
        }
      }
    }, utileroIds.length ? { maxWait: 5000, timeout: 20000 } : undefined);

    return NextResponse.json({ ok: true, cantidad: validacion.movimientos.length });
  } catch (err) {
    if (err instanceof ErrorTareaUtilero) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST movimientos lote:", err);
    return NextResponse.json({ error: "Error al guardar los movimientos" }, { status: 500 });
  }
}
