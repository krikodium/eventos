import { auth } from "./auth";
import { ErrorNegocio } from "./errores-api";
import { permisosDe, type EventosPermisos } from "./permisos";

export type SesionApi = {
  usuarioId: string;
  isAdmin: boolean;
  permisos: EventosPermisos;
};

/**
 * Sesión de un endpoint de la API. Los permisos vienen del callback jwt, que
 * los recalcula contra la base en cada request (auth.ts).
 */
export async function sesionApi(): Promise<SesionApi> {
  const session = await auth();
  if (!session?.user?.id) throw new ErrorNegocio(401, "No autorizado");
  if (session.user.sinVerificar) {
    throw new ErrorNegocio(503, "No se pudo verificar la sesión. Reintentá en unos segundos.");
  }
  return {
    usuarioId: session.user.id,
    isAdmin: session.user.role === "ADMIN",
    permisos: permisosDe(session.user)!,
  };
}

/** 403 si no se cumple la condición de permiso. */
export function exigirPermiso(condicion: boolean, mensaje = "No autorizado") {
  if (!condicion) throw new ErrorNegocio(403, mensaje);
}
