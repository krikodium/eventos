# Presupuestos

Módulo comercial: se arma un presupuesto por **sectores** e **ítems (líneas)**,
en pesos y dólares por separado, y cuando el cliente confirma se convierte en
evento.

## Un solo modelo: sectores y líneas

- `PresupuestoSector` agrupa líneas. Sin `grupoOpcion` es **base** (siempre
  suma). Los sectores que comparten `grupoOpcion` son **alternativas**: no se
  suman entre sí; entra al total la que tenga `elegido = true` (a lo sumo una
  por grupo, la API desmarca las demás).
- `PresupuestoLinea` tiene costo HC y precio al cliente, **moneda propia**
  (`ARS` | `USD`), canal de pago al proveedor y proveedor opcional. Una línea
  `deshabilitado` no suma.
- El generador viejo (`presupuestos-generator.tsx`, ítems JSON en
  `Presupuesto.items`) **se retiró**. Lo que valía la pena se portó al editor:
  PDF cliente/interno con jsPDF (`src/lib/presupuestos/pdf.ts`), mismo
  masthead y mismos términos y condiciones, ahora por sector y por moneda.

### Flujo

1. `/presupuestos/nuevo` (opcional `?eventoId=`): datos de cabecera → crea el
   presupuesto vacío y lleva al editor. Si el evento ya tiene versiones, se
   listan para abrir una en vez de duplicar.
2. `/presupuestos/[id]`: datos editables, relación con el evento, editor de
   sectores/líneas, PDF y estado de pagos a proveedores.
3. Presupuesto libre → botón **Crear evento** (elige estado inicial). Copia
   cliente, fecha, Nº, forma de pago y el total ARS vigente, y los vincula. Si
   ya tenía evento, devuelve ese (no duplica).

Enlaces viejos `/presupuestos/nuevo?presupuestoId=X` redirigen a `/presupuestos/X`.

## Totales: por moneda, calculados en el servidor

**Decisión:** dos columnas separadas, `Presupuesto.totalArs` y
`Presupuesto.totalUsd`, `numeric(16,2)` (en Prisma `Decimal`). Se descartó un
único total con `presupuestoMoneda` porque un mismo presupuesto mezcla líneas en
pesos y en dólares; ARS y USD **nunca se suman ni se convierten**.

- Regla (total vigente al cliente): suman las líneas activas de los sectores
  base y de la alternativa elegida de cada grupo. Cada línea se redondea a
  centavos (HALF_UP) y después se suma. Una alternativa sin elegir no entra
  (el editor y el PDF lo avisan).
- Se calcula con `Prisma.Decimal` en `src/lib/presupuestos/totales.ts`
  (`recalcularTotales`). Toda ruta que cambia un sector o una línea, la
  conversión y crear-evento lo llaman **dentro de la misma transacción**,
  después de tomar el lock de fila del presupuesto (`SELECT … FOR UPDATE`):
  dos cambios simultáneos no pueden dejar un total viejo.
- El cliente **nunca** manda totales. `PUT /api/presupuestos/[id]` solo acepta
  cabecera.
- `Presupuesto.total` (Float) queda como **legado**: espejo de `totalArs` para
  lectores viejos. No usarlo en código nuevo.
- Las columnas de línea (`cantidad`, `costoUnitario`, `precioUnitario`) siguen
  siendo `Float` heredado; la entrada se valida a 2 decimales y con topes
  (`validar-linea.ts`), y el total se calcula en Decimal.

### Para la sesión de eventos: presupuesto vigente

`src/lib/presupuestos/vigente.ts`:

- `presupuestoVigenteDeEvento(eventoId)` → `{ id, presupuestoNro, totales: { ARS, USD }, versiones, pendienteConversion, actualizadoEn } | null`
- `presupuestosVigentesPorEvento(eventoIds)` → `Map` (una sola consulta, para listados).

Vigente = **la versión creada más recientemente** del evento (no existe un
estado "aceptado"; si se agrega, se cambia solo ahí). **No** se suman versiones.
Los totales vienen como string decimal (`"1234.50"`).

`Evento.presupuestoTotal` (Float heredado, **solo ARS**) lo leen cartera,
rendición y la ficha del evento. `recalcularTotales` lo sincroniza con
`totalArs` en la misma transacción cada vez que cambia la **versión vigente**
de un evento vinculado (y al crear el evento desde el presupuesto). Limitaciones
conocidas:

- La parte **USD no está en ese campo** (no se convierte a pesos). Un
  presupuesto 100 % USD deja `presupuestoTotal = 0`. Pendiente para la sesión
  de eventos: que esos lectores usen `presupuestosVigentesPorEvento()` y
  muestren ARS y USD por separado.
- Al crear una versión nueva (vacía), el evento conserva el total anterior
  hasta que se carga la primera línea de la nueva versión.
- Si alguien edita a mano `presupuestoTotal` desde el formulario del evento, el
  próximo cambio del presupuesto vigente lo pisa.

## Presupuestos viejos (`items` JSON): conversión

- Un presupuesto está **pendiente** si `itemsConvertidosAt IS NULL` y `items`
  tiene al menos un ítem con concepto o importe. Se muestra en **solo lectura**
  con el botón **Convertir**; mientras tanto no se pueden crear sectores ni el
  evento.
- `POST /api/presupuestos/[id]/convertir` (admin): en una transacción crea un
  sector "Ítems" (una línea ARS por ítem, costo = precio interno, precio =
  precio al cliente, canal "a definir") y, si había, un sector base
  "Honorarios y cargas" (honorarios como precio al cliente; cargas sociales e
  impuestos como costo). Así el total convertido coincide con el del generador.
  Un ítem con cantidad inválida se crea desactivado con una nota; precio
  inválido → 0 con nota.
- **Idempotente:** bajo el lock de fila revisa `itemsConvertidosAt`; una segunda
  llamada no crea nada. **No borra datos:** el JSON queda intacto.
- Los presupuestos nuevos nacen con `items = []` e `itemsConvertidosAt` = alta.

## API

Todas las rutas son **solo ADMIN** (lectura y escritura): los empleados no
tienen acceso a presupuestos. Las escrituras exigen además que `Origin` sea el
de la app. Errores: mensajes genéricos (nunca `err.message`), 400 validación,
401/403 permisos, 404 inexistente (también en PUT/PATCH/DELETE), 409 conflicto.

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/presupuestos[?eventoId=<id>\|libres]` | Lista con `totales` y `pendienteConversion` |
| POST | `/api/presupuestos` | Alta de cabecera (opcional `eventoId`) |
| GET/PUT/DELETE | `/api/presupuestos/[id]` | Cabecera; DELETE solo libres |
| GET/POST | `/api/presupuestos/[id]/sectores` | Sectores con líneas / alta de sector |
| PATCH/DELETE | `/api/presupuestos/sectores/[sectorId]` | Renombrar, grupo, elegir alternativa / baja |
| POST | `/api/presupuestos/sectores/[sectorId]/lineas` | Alta de línea |
| PATCH/DELETE | `/api/presupuestos/lineas/[lineaId]` | Edición (revalida la línea completa) / baja |
| POST | `/api/presupuestos/[id]/convertir` | Conversión del generador viejo |
| POST | `/api/presupuestos/[id]/crear-evento` | Crea y vincula el evento (`{ estado }` opcional) |

Las mutaciones de sector/línea devuelven `totales: { ARS, USD }` recalculados.
Se eliminó `ensureTable()` (DDL en cada request): la estructura sale solo de los
scripts SQL.

### Auditoría

Tabla `PresupuestoAuditoria` (sin FK, sobrevive al borrado): `usuarioId`,
`accion` (`presupuesto.creado|editado|eliminado|convertido|evento_creado`,
`sector.*`, `linea.*`), `detalle` JSON con antes/después. Se escribe con el
mismo `tx` del cambio.

## Base de datos (SQL aditivo, nadie lo corre desde la app)

Script nuevo: `prisma/eventos-migration-presupuestos-totales.sql` (idempotente).
Agrega `totalArs`, `totalUsd`, `itemsConvertidosAt`, la tabla
`PresupuestoAuditoria` y hace backfill de totales para los presupuestos que ya
tenían sectores/líneas.

Orden (hay que correrlo **antes** de desplegar este código: Prisma lee las
columnas nuevas en todas las pantallas del módulo):

1. `prisma/eventos-migration-presupuestos.sql` (tabla base, si no existe)
2. `prisma/eventos-migration-presupuestos-evento.sql`
3. `prisma/eventos-migration-presupuesto-lineas.sql`
4. `prisma/eventos-migration-presupuestos-totales.sql` ← nuevo

`DEPLOY.md` no lista todavía los scripts de presupuestos: hay que agregarlos en
ese orden después de los 7 actuales.

## Auditorías (2026-11-26)

**`security-auditor`: APROBADO CON OBSERVACIONES.** Sin críticos. Los 7 puntos:
autorización (todas las rutas admin + Origin en escrituras), inyección SQL
(solo `$queryRaw` con template tag), precisión (Decimal + HALF_UP en el server),
dual-currency, atomicidad (lock + recálculo + auditoría en un tx), validación
server-side y audit trail: OK. Corregido después de la auditoría:

- [importante] `Evento.presupuestoTotal` quedaba viejo: ahora se sincroniza en
  `recalcularTotales` (ver arriba; la parte USD sigue pendiente en eventos).
- [importante] Un PATCH que movía un sector ya elegido a otro grupo dejaba dos
  alternativas elegidas: ahora se desmarca el resto con `elegido` final.
- [menor] Guarda "convertí primero" en todas las rutas de sector/línea, no solo
  en el alta de sector.
- [menor] Total por encima de `numeric(16,2)` → 400 con mensaje claro.
- [menor] PDF: subtotal por línea redondeado a centavos como el servidor.

Queda abierto (fuera de este módulo): el rol vive en el JWT 30 días
(`src/lib/auth.ts`); a un admin degradado no se le corta el acceso hasta que
vence el token.

**`db-reviewer`: APROBADO CON OBSERVACIONES.** SQL aditivo, idempotente y
alineado con el schema. Corregido: el backfill espeja `total`, castea vía
`::text::numeric` (mismo valor que `Prisma.Decimal`), trata NaN/Infinity como 0,
agrupa por el presupuesto del sector, pone en 0 los que quedaron sin líneas
vigentes y corre en una transacción; `@@index([eventoId])` declarado en el
schema; `vigente.ts` ya no carga el JSON `items` de todas las versiones.
Queda abierto: el listado de eventos de `/presupuestos` no está paginado.
