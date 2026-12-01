# Auditoría backend — 2026-11

Rama `claude/focused-rubin-da1aad` (base `77afb17`). Revisada por los
subagentes del repo `security-auditor` (código de plata y permisos) y
`db-reviewer` (SQL, schema, queries). Ninguno ejecutó nada contra la base.

## Resultado

| Revisión | Primera pasada | Después de los fixes |
|---|---|---|
| `security-auditor` | Aprobado con cambios (0 críticos, 5 importantes) | Re-verificado: aprobado; su único importante nuevo (fail-open de sesión) quedó corregido |
| `db-reviewer` | Bloqueante (2 críticos, 3 importantes) | críticos e importantes corregidos |

## Hallazgos y qué se hizo

### Críticos (db-reviewer)

1. **SQL 3a no conservaba el acceso a Finanzas.** `navReportes` antes no
   controlaba nada, pero la pantalla de Usuarios lo guardaba; el script solo
   tocaba filas sin la clave, así que un empleado con `true` guardado pasaba a
   ver Finanzas. **Fix:** 3a pisa `navReportes` en todas las filas (true solo
   para las 3 cuentas de la lista vieja) y 3a/3b se aplican una sola vez,
   controlados por la tabla marca `_MigracionAplicada`.
2. **DEPLOY.md presentaba como idempotente el paso 2**
   (`usuarios-independientes.sql`), que borra usuarios y exige la tabla `User`.
   **Fix:** marcado como destructivo / una sola vez / ya aplicado; producción
   corre solo 8 → 11; se documenta que falta un bootstrap para bases nuevas.

### Importantes

| Hallazgo | Fuente | Fix |
|---|---|---|
| Carrera: un PATCH podía cambiar la moneda de una cotización entre la validación y el lock, y quedaba un pago ARS imputado a una cotización USD | ambos | `verificarSaldoCotizaciones` revalida evento, proveedor y moneda sobre la fila bloqueada (POST, lote y PATCH) |
| PUT evento devolvía la fila completa (montos) a empleados | security | no-admin recibe solo `{ id, ...camposEditados }` |
| Leer y escribir sin lock en pagos a utileros y al sacar un utilero (actualizaciones perdidas, borrar un pago sin permiso) | ambos | `SELECT … FOR UPDATE` al inicio de la transacción (`src/lib/bloqueos.ts` y locks por evento+utilero) |
| Admins nuevos recibían Finanzas por default (antes no dependía del rol) | security | al crear o promover un ADMIN se guarda `navReportes: false` |
| Lote: N+1 secuencial dentro de la transacción, riesgo de timeout de 5 s | db | `timeout: 20000, maxWait: 5000` y una sola lectura de tareas existentes |
| Sesión: consulta a la base en cada `auth()` y deslogueo ante un error transitorio | db | `React.cache` por request; un error de base mantiene el token (solo `activo=false` o `authVersion` distinto cortan la sesión) |
| `verMontosPresupuesto` existe pero no se aplica | security | **Pendiente de la sesión de presupuestos** (sus APIs están fuera del alcance de esta rama). Avisado en las notas compartidas y marcado en `docs/api-contratos.md` |

### Menores

| Hallazgo | Estado |
|---|---|
| Backfill de moneda de utileros no verificaba filas en USD | corregido: `RAISE EXCEPTION` si existe alguna |
| Baja de evento sin transacción ni auditoría | corregido: transacción con lock + `EVENTO/ELIMINAR` |
| Fotos "anterior" de auditoría con lectura sin lock en ingresos, caja y tareas | corregido: `bloquearFila` |
| 403 después de buscar el registro en pagos-proveedor/[id] (revelaba existencia) | corregido: 403 temprano |
| `.toDecimalPlaces(2)` sin modo explícito | corregido: `ROUND_HALF_UP` |
| Alta de tarea devolvía montos de pago a quien no los puede ver | corregido: respuesta proyectada |
| Sin tope de pagos a utileros | decisión: se permite (saldo a favor); documentado en el contrato |
| Paso 3d del SQL (quitar `eliminarPagosProveedor` guardado) | se deja comentado: decide el usuario |
| `RegistroAuditoria.detalle` TEXT y sin índice por fecha | aceptado: sigue el patrón de `PagoProveedorAuditoria`; agregar `@@index([eventoId, createdAt])` cuando haya pantalla de historial |
| Fuera del diff: `api/presupuestos/route.ts` devuelve `err.message` y hace DDL en runtime | pendiente de la sesión de presupuestos (avisado) |

## Re-verificación (security-auditor, segunda pasada)

Confirmó resueltos la carrera de moneda, el PUT de evento, los locks
(`bloqueos.ts` sin vía de inyección: tablas en lista blanca, id bindeado) y el
default de Finanzas para admins. Marcó un importante nuevo, ya corregido:

- **Fail-open de la sesión** (`auth.ts`): ante un error de base se usaba el
  rol/permisos viejos del token. **Fix:** la sesión queda `sinVerificar`, el
  callback `session` la degrada a EMPLEADO sin ningún permiso y `sesionApi()`
  responde 503. No desloguea, pero tampoco concede nada.

Menores de la segunda pasada, corregidos: lock del evento en el PUT (foto
"anterior" de la auditoría); `_MigracionAplicada` declarada en `schema.prisma`
como modelo `MigracionAplicada` para que no aparezca como drift.

## Verificación

- `npx tsc --noEmit`, `npx eslint src scripts`, `npx next build`: en verde.
- `npm run check:registro`, `npx tsx scripts/check-agenda-proveedores.ts`,
  `npm run check:cartera`, `npm run check:backend` (nuevo): OK. Los cuatro se
  leyeron antes de correrlos: son puros, no tocan la base.
- No se probó contra una base real (por política, nadie ejecuta contra Neon):
  los `FOR UPDATE`, el SQL y el login con la columna `activo` quedan sin
  probar en ejecución hasta que el usuario aplique la migración.
