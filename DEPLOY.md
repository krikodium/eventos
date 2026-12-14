# Deploy en Vercel + Neon

Eventos usa PostgreSQL en Neon y mantiene sus propias tablas de negocio y
autenticación. **No hay migraciones automáticas**: el build solo genera el
cliente Prisma. Los cambios de base son scripts SQL en `prisma/*.sql` que se
aplican a mano, desde el SQL Editor de Neon, **antes** de desplegar el código
que los necesita.

> No usar `prisma migrate dev`, `prisma migrate reset` ni `prisma db push`
> contra Neon: el proyecto no tiene carpeta de migraciones y Prisma
> intentaría recrear o resetear el esquema. (El viejo `npm run db:setup` hacía
> eso y se eliminó.)

## Orden de los scripts SQL

Todos son idempotentes **salvo el paso 2**, que es destructivo (ver abajo).

> **Producción (base existente): al 2026-12-14 están aplicados los pasos 1 a 16; no hay pendientes.**
> Nunca volver a correr el paso 2.

### Lista completa, en orden

| # | Script | Qué hace |
|---|---|---|
| 1 | `prisma/eventos-tables.sql` | Tablas base de negocio. |
| 2 | `prisma/eventos-migration-usuarios-independientes.sql` | ⚠️ **NO idempotente, destructivo, una sola vez.** Crea `EventosUsuario`, copia 3 cuentas desde la tabla heredada `User` y **borra de `EventosUsuario` a todos los demás usuarios**. Falla si no existe `User`. Ya está aplicado en producción: no volver a correrlo. |
| 3 | `prisma/eventos-migration-acceso-temporal.sql` | Claves temporales y `authVersion`. |
| 4 | `prisma/eventos-sync-schema.sql` | Alinea columnas con el schema (cubre los scripts legacy de abajo). |
| 5 | `prisma/eventos-migration-factura-pagos.sql` | `PagoProveedor.numeroFactura`. |
| 6 | `prisma/eventos-migration-tc-por-movimiento.sql` | TC por movimiento (pagos, cobros, caja). |
| 7 | `prisma/eventos-migration-vencimientos-proveedor.sql` | Fecha límite de cotizaciones y `PagoProveedorAuditoria`. |
| 8 | `prisma/eventos-migration-tipos-ingreso.sql` | Tipos de cobro SENA/ANTICIPO/PAGO (actualiza datos viejos). |
| 9 | `prisma/eventos-migration-presupuestos-evento.sql` | `Presupuesto.eventoId`. |
| 10 | `prisma/eventos-migration-presupuesto-lineas.sql` | Sectores y líneas de presupuesto. |
| 11 | `prisma/eventos-migration-presupuestos-totales.sql` | `Presupuesto.totalArs/totalUsd`, `itemsConvertidosAt` y `PresupuestoAuditoria`. Recalcula los totales desde las líneas y **reescribe `Presupuesto.total`** con el total ARS; antes guarda una copia en `_bk_presupuesto_total`. **Obligatorio: sin estas columnas se caen Presupuestos y el detalle del evento.** |
| 12 | `prisma/eventos-migration-backend-permisos.sql` | `EventosUsuario.activo`, tabla `RegistroAuditoria`, permisos administrables (Finanzas, presupuestos), moneda ARS explícita en pagos a utileros. **Obligatorio antes del deploy de esta versión: sin la columna `activo` nadie puede iniciar sesión.** |
| 13 | `prisma/eventos-migration-lugar-seguro.sql` | Lugar, dirección y datos del seguro del evento. **Obligatorio: sin estas columnas se cae el detalle del evento.** |
| 14 | `prisma/eventos-migration-auditoria-utileros.sql` | Misma tabla `RegistroAuditoria` que el paso 12 (idempotente; no hace nada si el 12 ya corrió). |
| 15 | `prisma/eventos-migration-agenda-tareas.sql` | Tabla `AgendaTarea` (agenda del inicio). **Obligatorio: sin ella se cae el calendario.** |
| 16 | `prisma/eventos-migration-indice-cotizaciones.sql` | Índice `PagoProveedor(rol, fechaVencimiento)` para la deuda vencida del inicio. Solo aditivo; sin él funciona igual, pero más lento. |

En una base que ya tenía aplicados los pasos 1–7, alcanza con correr 8 → 16.
Correr de nuevo cualquiera de los pasos 1 y 3–16 no cambia nada (el 12 aplica
sus cambios de permisos una sola vez, registrados en la tabla `_MigracionAplicada`).

**Base nueva:** hoy no hay un script de bootstrap de `EventosUsuario` sin la
tabla `User` heredada (el paso 2 la exige). Para instalar desde cero hay que
crear `EventosUsuario` a mano según `schema.prisma`; queda pendiente un script
específico.

### Legacy (ya cubiertos por `eventos-sync-schema.sql`)

Solo para bases muy viejas que no pasaron por el paso 4; si se corrió
`eventos-sync-schema.sql`, no hacen falta:
`eventos-alter-evento.sql`, `eventos-migration-caja-chica-asignada.sql`,
`eventos-migration-caja-chica-sentido.sql`, `eventos-migration-empleados-permisos.sql`,
`eventos-migration-metodos-pago.sql`, `eventos-migration-presupuestos.sql`,
`eventos-migration-utileros-tareas.sql`.

### No son migraciones

| Script | Cuándo |
|---|---|
| `prisma/eventos-cleanup-email.sql` | Una vez, después de comprobar el acceso por claves temporales en producción (borra la tabla de tokens heredada). |
| `prisma/eventos-reset-datos.sql` | **Destructivo e irreversible**: vacía los datos de negocio. Nunca en un deploy. |
| `prisma/fix-migration.sql` | Histórico: limpiaba una migración fallida de `_prisma_migrations`. No usar. |

## Variables de entorno

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión PostgreSQL de Neon |
| `AUTH_SECRET` | Firma segura de sesiones |

## Deploy

1. Aplicar en Neon los scripts SQL pendientes (tabla de arriba).
2. Desplegar: Vercel despliega automáticamente al actualizar la rama de
   producción. El comando de build es:

```bash
prisma generate && next build
```

`npm run db:validate` valida el schema sin tocar la base.

## Después del deploy de la versión de permisos (paso 12)

- Finanzas y Reportes dejan de depender de una lista de emails: es el permiso
  **"Ver Finanzas y Reportes"** (`navReportes`). El script conserva el acceso de
  las tres cuentas que estaban en la lista y se lo quita al resto. Se
  administra desde Usuarios (también para administradores).
- Los cambios de permisos aplican en el próximo request del usuario, sin que
  tenga que volver a entrar. Cambiar el rol o desactivar un usuario corta sus
  sesiones abiertas.
- A los empleados existentes se les quita el acceso a Presupuestos y a los
  montos de presupuesto (decisión de negocio); un admin puede volver a darlo.
- Opcional: el script trae comentado un `UPDATE` para quitar
  "eliminar registros de proveedores" a todos los empleados.

## Datos de demostración

`npm run db:seed` / `npm run db:seed:demo` **escriben en la base** apuntada por
`DATABASE_URL`: cargan eventos, proveedores y utileros de ejemplo. No crean ni
modifican usuarios. No correrlos contra producción.
