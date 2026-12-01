# Deploy en Vercel + Neon

Eventos usa PostgreSQL en Neon y mantiene sus propias tablas de negocio y
autenticación. El build genera Prisma, pero no ejecuta migraciones
automáticamente.

## Preparar la base

Para una instalación nueva, ejecutar los scripts SQL en este orden:

1. `prisma/eventos-tables.sql`
2. `prisma/eventos-migration-usuarios-independientes.sql`
3. `prisma/eventos-migration-acceso-temporal.sql`
4. `prisma/eventos-sync-schema.sql`
5. `prisma/eventos-migration-factura-pagos.sql`
6. `prisma/eventos-migration-tc-por-movimiento.sql`
7. `prisma/eventos-migration-vencimientos-proveedor.sql`
8. `prisma/eventos-migration-lugar-seguro.sql`
9. `prisma/eventos-migration-auditoria-utileros.sql`
10. `prisma/eventos-migration-agenda-tareas.sql`

Los scripts están preparados para ejecutarse desde el SQL Editor de Neon.
En una base existente, aplicar las migraciones de lugar y seguro, auditoría
de utileros y tareas de agenda antes de desplegar esta versión.

## Variables de entorno

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión PostgreSQL de Neon |
| `AUTH_SECRET` | Firma segura de sesiones |

## Deploy

El proyecto se despliega automáticamente en Vercel al actualizar la rama de
producción. El comando de build es:

```bash
prisma generate && next build
```

Después de comprobar el nuevo acceso en producción, ejecutar
`prisma/eventos-cleanup-email.sql` para eliminar la tabla heredada de tokens.

## Datos de demostración

`npm run db:seed` carga datos de ejemplo de eventos, proveedores y utileros.
No crea ni modifica usuarios.
