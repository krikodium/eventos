import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import {
  PERMISO_KEYS,
  PERMISOS_CONFIGURABLES_EN_ADMIN,
  type EventosPermisoKey,
  resolvePermisos,
} from "@/lib/permisos";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Administración de un usuario. Solo ADMIN. Todos los campos son opcionales:
 *
 * - `eventosPermisos`: objeto parcial { clave: boolean }. Se mezcla con lo
 *   guardado. Claves desconocidas se ignoran. A un ADMIN solo se le pueden
 *   cambiar las claves de PERMISOS_CONFIGURABLES_EN_ADMIN (hoy: navReportes).
 *   Aplica en el próximo request del usuario, sin re-login (auth.ts recarga).
 * - `role`: "ADMIN" | "EMPLEADO". Corta las sesiones del usuario (authVersion+1).
 * - `activo`: boolean. false = no puede entrar y su sesión se corta en el
 *   próximo request (authVersion+1). true = reactivar (conserva su contraseña;
 *   si no tiene, generar acceso temporal con POST /acceso-temporal).
 *
 * Guardas: un admin no puede cambiarse el rol ni desactivarse a sí mismo, y
 * nunca puede quedar el sistema sin al menos un ADMIN activo.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin);
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, ["eventosPermisos", "role", "activo"]);
    if (Object.keys(body).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    let nuevoRol: "ADMIN" | "EMPLEADO" | undefined;
    if (Object.hasOwn(body, "role")) {
      if (body.role !== "ADMIN" && body.role !== "EMPLEADO") throw new ErrorNegocio(400, "Rol inválido");
      nuevoRol = body.role;
    }
    let nuevoActivo: boolean | undefined;
    if (Object.hasOwn(body, "activo")) {
      if (typeof body.activo !== "boolean") throw new ErrorNegocio(400, "activo debe ser booleano");
      nuevoActivo = body.activo;
    }
    let permisosEntrada: Partial<Record<EventosPermisoKey, boolean>> | undefined;
    if (Object.hasOwn(body, "eventosPermisos")) {
      const raw = body.eventosPermisos;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ErrorNegocio(400, "eventosPermisos tiene que ser un objeto");
      }
      permisosEntrada = {};
      for (const k of PERMISO_KEYS) {
        const v = (raw as Record<string, unknown>)[k];
        if (v === undefined) continue;
        if (typeof v !== "boolean") throw new ErrorNegocio(400, `eventosPermisos.${k} debe ser booleano`);
        permisosEntrada[k] = v;
      }
    }

    if (id === s.usuarioId && (nuevoRol === "EMPLEADO" || nuevoActivo === false)) {
      throw new ErrorNegocio(400, "No podés quitarte el rol de administrador ni desactivarte a vos mismo");
    }
    if (id === s.usuarioId && permisosEntrada) {
      throw new ErrorNegocio(400, "No podés cambiar tus propios permisos: pedíselo a otro administrador");
    }

    const usuario = await prisma.$transaction(async (tx) => {
      // Serializa cambios sobre administradores: dos admins que se degradan en
      // paralelo no pueden dejar el sistema sin ninguno.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "EventosUsuario" WHERE "role" = 'ADMIN' OR "id" = ${id} ORDER BY "id" FOR UPDATE`
      );
      const target = await tx.eventosUsuario.findUnique({
        where: { id },
        select: { id: true, email: true, role: true, activo: true, eventosPermisos: true },
      });
      if (!target) throw new ErrorNegocio(404, "Usuario no encontrado");

      const rolFinal = nuevoRol ?? target.role;
      const activoFinal = nuevoActivo ?? target.activo;

      if (target.role === "ADMIN" && target.activo && (rolFinal !== "ADMIN" || !activoFinal)) {
        const otrosAdmins = await tx.eventosUsuario.count({
          where: { role: "ADMIN", activo: true, id: { not: id } },
        });
        if (otrosAdmins === 0) throw new ErrorNegocio(409, "Tiene que quedar al menos un administrador activo");
      }

      const data: Prisma.EventosUsuarioUpdateInput = {};
      if (permisosEntrada) {
        if (rolFinal === "ADMIN") {
          const invalidas = Object.keys(permisosEntrada).filter(
            (k) => !PERMISOS_CONFIGURABLES_EN_ADMIN.includes(k as EventosPermisoKey)
          );
          if (invalidas.length > 0) {
            throw new ErrorNegocio(400, `A un administrador solo se le puede cambiar: ${PERMISOS_CONFIGURABLES_EN_ADMIN.join(", ")}`);
          }
        }
        const guardados =
          target.eventosPermisos && typeof target.eventosPermisos === "object" && !Array.isArray(target.eventosPermisos)
            ? (target.eventosPermisos as Record<string, unknown>)
            : {};
        // Solo claves vigentes: las de permisos eliminados (navUsuarios) se descartan.
        const limpios: Record<string, boolean> = {};
        for (const k of PERMISO_KEYS) {
          if (typeof guardados[k] === "boolean") limpios[k] = guardados[k] as boolean;
        }
        // Finanzas (montos globales) solo lo otorga o lo quita quien ya lo tiene.
        // Quitarlo también: sin Finanzas, permitiría después restablecer ese acceso.
        // Se compara contra el valor efectivo: un ADMIN sin valor guardado lo tiene.
        const finanzasActual = resolvePermisos(target.role, target.eventosPermisos).navReportes;
        if (permisosEntrada.navReportes !== undefined && permisosEntrada.navReportes !== finanzasActual) {
          exigirPermiso(s.permisos.navReportes, "Solo quien ve Finanzas y Reportes puede cambiar ese permiso");
        }
        data.eventosPermisos = { ...limpios, ...permisosEntrada };
      }
      // Promoción a ADMIN: Finanzas no viene con el rol. Si no hay un valor
      // guardado (ni se manda uno), queda explícitamente en false.
      if (nuevoRol === "ADMIN" && target.role !== "ADMIN") {
        const base = (data.eventosPermisos ?? target.eventosPermisos ?? {}) as Record<string, unknown>;
        const objeto = typeof base === "object" && !Array.isArray(base) ? base : {};
        if (typeof objeto.navReportes !== "boolean") {
          data.eventosPermisos = { ...objeto, navReportes: false };
        }
      }
      if (nuevoRol !== undefined && nuevoRol !== target.role) data.role = nuevoRol;
      if (nuevoActivo !== undefined && nuevoActivo !== target.activo) data.activo = nuevoActivo;
      // Cambio de rol o desactivación: se invalidan las sesiones abiertas.
      if (data.role !== undefined || data.activo === false) data.authVersion = { increment: 1 };

      if (Object.keys(data).length === 0) {
        return { id: target.id, role: target.role, activo: target.activo };
      }
      const actualizado = await tx.eventosUsuario.update({
        where: { id },
        data,
        select: { id: true, role: true, activo: true, eventosPermisos: true },
      });
      await registrarAuditoria(tx, {
        entidad: "USUARIO",
        entidadId: id,
        eventoId: null,
        usuarioId: s.usuarioId,
        accion: "EDITAR",
        detalle: {
          email: target.email,
          anterior: { role: target.role, activo: target.activo, eventosPermisos: target.eventosPermisos },
          nuevo: actualizado,
        },
      });
      return { id: actualizado.id, role: actualizado.role, activo: actualizado.activo };
    });

    return NextResponse.json({ ok: true, usuario });
  } catch (err) {
    return respuestaError(err, "PATCH usuario", "Error al guardar el usuario");
  }
}
