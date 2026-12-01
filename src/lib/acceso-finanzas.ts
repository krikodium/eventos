import { permisosDe, type EventosPermisos } from "./permisos";

type IdentidadFinanzas =
  | { role?: string | null; permisos?: EventosPermisos | null }
  | null
  | undefined;

/**
 * Acceso a Finanzas y Reportes (montos globales de todos los eventos).
 *
 * Antes era una lista de emails fija en este archivo. Ahora es el permiso
 * administrable `navReportes`: los admins lo tienen por default y se les puede
 * quitar; a un empleado se le puede dar. La migración
 * prisma/eventos-migration-backend-permisos.sql conserva el acceso de las
 * cuentas que estaban en la lista vieja y se lo quita a las demás.
 */
export function puedeVerFinanzas(usuario: IdentidadFinanzas): boolean {
  return permisosDe(usuario)?.navReportes ?? false;
}
