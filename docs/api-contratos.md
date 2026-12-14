# Contratos de la API (backend 2026-11)

Endpoints nuevos o cambiados en la rama `claude/focused-rubin-da1aad`. Para las
sesiones de UI: todo lo que acá dice "permiso" se chequea en el servidor; la UI
solo debería ocultar lo que el usuario no puede hacer.

## Convenciones

- **Errores**: siempre `{ "error": string }` con status 400 (validación), 401
  (sin sesión), 403 (sin permiso), 404 (no existe), 409 (conflicto: sobrepago,
  último admin, registro referenciado, alta concurrente), 500 (mensaje genérico,
  nunca el error interno).
- **Montos**: string o number decimal con punto, > 0 y hasta 2 decimales
  (`"1500.50"`). Las columnas son `Float` legacy; las sumas y comparaciones
  nuevas usan `Prisma.Decimal` con redondeo HALF_UP a centavos.
- **Moneda**: la da `metodoPago` (`EFECTIVO_ARS | EFECTIVO_USD | TRANSF_ARS | TRANSF_USD`).
  `tipoCambio` (USD→ARS, hasta 6 decimales) solo en métodos `*_USD`; `null` =
  usa el TC del evento. `numeroFactura` (≤ 40 caracteres) solo en `TRANSF_*`.
- **Fechas**: `"YYYY-MM-DD"` (o ISO).
- **Campos desconocidos** en los PATCH nuevos → 400 `Campo no editable: X`.
- **PATCH parcial**: solo se tocan los campos presentes. En los movimientos de
  plata, si se cambia `metodoPago` a uno que no admite el `tipoCambio` o la
  `numeroFactura` guardados y el body no los menciona, se limpian a `null`; si
  el body los manda y no corresponden → 400.
- **Auditoría**: cada alta/edición/baja deja una fila en `RegistroAuditoria`
  (o `PagoProveedorAuditoria` para proveedores) en la misma transacción.

---

## Cobros al cliente (Ingreso)

### ~~POST /api/ingresos~~ — ELIMINADO
No lo usaba ninguna UI y escribía sin auditoría. El alta de cobros es por el
lote: `POST /api/eventos/[id]/movimientos` con filas `tipo: "INGRESO"`.

### PATCH /api/ingresos/[id]
- **Permiso**: solo ADMIN.
- **Body** (todos opcionales, al menos uno): `monto`, `metodoPago`,
  `tipoCambio`, `fecha`, `concepto` (≤ 500, `null` borra), `numeroFactura`,
  `tipo` (`SENA | ANTICIPO | PAGO`).
- **200**: el `Ingreso` actualizado.

### DELETE /api/ingresos/[id]
- **Permiso**: solo ADMIN. **200**: `{ "ok": true }`.

## Caja chica (CajaChicaEvento)

### ~~POST /api/caja-chica~~ — ELIMINADO
Igual que ingresos: el alta es por el lote (`tipo: "CAJA"`), permiso `cajaChicaVer`.

### PATCH /api/caja-chica/[id]
- **Permiso**: ADMIN o `cajaChicaEditar`.
- **Body** (opcionales): `monto`, `metodoPago`, `tipoCambio`, `fecha`,
  `concepto`, `sentido` (`INGRESO | EGRESO`), `empleadaEncargada` (≤ 120, no vacío).
- **200**: el `CajaChicaEvento` actualizado.

### DELETE /api/caja-chica/[id]
- **Permiso**: ADMIN o `cajaChicaEditar`. **200**: `{ "ok": true }`.

## Lote de movimientos

### POST /api/eventos/[id]/movimientos (cambiado)
Body y permisos de alta sin cambios (`{ movimientos: Fila[] }`, máx. 50). Nuevo:
- Toda la carga deja auditoría (antes solo los pagos a proveedores).
- Fila `UTILERO` cuya tarea (evento, utilero, tipo) ya existe: pisa el monto,
  y eso ahora requiere **ADMIN o `planillaUtilerosEditarTareas`**; con solo
  `planillaUtilerosAgregar` → 403 y no se guarda nada del lote.
- Pagos imputados a una cotización (`compromisoId`): si lo ya imputado + los
  pagos del lote superan el monto de la cotización (tolerancia 0,01, misma
  moneda) → **409** y no se guarda nada.

## Pagos a proveedores

### POST /api/pagos-proveedor (cambiado)
Igual que antes, más el control de sobrepago: un pago con `compromisoId` que
deje la cotización con más imputado que su monto → **409**.

### PATCH /api/pagos-proveedor/[id] (ampliado)
Antes solo cambiaba `fechaVencimiento` de una cotización.
- **Pago (`rol: MOVIMIENTO`)** — permiso ADMIN o `editarPagosProveedor`.
  Body: `monto`, `metodoPago`, `tipoCambio`, `fecha`, `concepto`,
  `numeroFactura`, `compromisoId` (`null` = desimputar; string = imputar a una
  cotización del mismo evento, mismo proveedor y misma moneda).
- **Cotización (`rol: COMPROMISO`)** — permiso ADMIN o `cargaCompromisosProveedor`.
  Body: `monto`, `metodoPago`, `tipoCambio`, `fecha`, `concepto`,
  `fechaVencimiento` (`null` = sin fecha). Con pagos imputados no se puede
  cambiar la moneda (409) ni bajar el monto por debajo de lo imputado (409).
- No se cambian proveedor, rubro, evento ni rol (borrar y volver a cargar).
- **200**: el `PagoProveedor` actualizado (antes `{ ok: true }`; quien solo
  mira `res.ok` sigue funcionando).

### DELETE /api/pagos-proveedor/[id] (sin cambios de contrato)
- Pago: ADMIN o `eliminarPagosProveedor` (default empleado ahora **false**).
- Cotización: ADMIN, `eliminarPagosProveedor` o `cargaCompromisosProveedor`;
  con pagos imputados → 400.

## Utileros en un evento (todo en ARS)

### POST /api/dias-utilero (cambiado)
- **Body**: `{ eventoId, utileroId, dias, tipo?, monto?, montoTransferencia?, montoEfectivo? }`.
  `tipo` ∈ `ARMADO | ARMADO_1 | ARMADO_2 | GUARDIA | EVENTO | DESARME_EVENTO | DESARME_DEPO`
  (default `EVENTO`; un tipo inválido ahora es 400, antes caía a EVENTO).
  Sin `monto` usa la tarifa del utilero.
- **Permiso**: crear → ADMIN, `planillaUtilerosAgregar` o
  `planillaUtilerosEditarTareas`; si la tarea ya existe (se pisa) → ADMIN o
  `planillaUtilerosEditarTareas`; `montoTransferencia`/`montoEfectivo` →
  ADMIN o `planillaUtilerosRegistrarPagos`.
- Evento o utilero inexistente → 404 (antes 500).
- **200**: el `DiaUtilero` (sin `montoTransferencia`/`montoEfectivo` si el
  usuario no tiene `planillaUtilerosVerPagosDetalle`).

### PATCH /api/dias-utilero/[id] (cambiado)
- **Body**: `monto`, `dias` (permiso `planillaUtilerosEditarTareas`);
  `montoTransferencia`, `montoEfectivo` (permiso `planillaUtilerosRegistrarPagos`,
  antes alcanzaba con el permiso de VER). Admin, todo.
- **200**: el `DiaUtilero`.

### DELETE /api/dias-utilero/[id] (nuevo)
- **Permiso**: ADMIN o `planillaUtilerosEliminar`. **200**: `{ "ok": true }`.

### POST /api/utileros-evento (cambiado)
- **Body**: `{ eventoId, utileroId, anticipo?, montoTransferencia?, montoEfectivo? }`
  (montos ≥ 0; `null`/`""` borra; `anticipo` borrado = 0).
- **Permiso**: ADMIN o `planillaUtilerosRegistrarPagos` (antes bastaba
  `planillaUtilerosVerPagosDetalle`, un permiso de lectura).
- Si la fila ya existe, solo cambia los campos presentes (antes un POST con un
  campo borraba los otros dos).
- Fija `metodoTransferencia = "TRANSF_ARS"` y `metodoEfectivo = "EFECTIVO_ARS"`
  cuando hay monto. Evento/utilero inexistente → 404.
- **200**: el `UtileroEnEvento`.

### PATCH /api/utileros-evento/[id] (cambiado)
- **Body**: `anticipo`, `montoTransferencia`, `montoEfectivo` (al menos uno).
- **Permiso**: ADMIN o `planillaUtilerosRegistrarPagos`. **200**: el `UtileroEnEvento`.

> No hay tope: anticipo + transferencia + efectivo pueden superar el total de
> las tareas del utilero (se permite a propósito, como saldo a favor que se
> compensa en otro evento). A diferencia de las cotizaciones de proveedores.

### DELETE /api/eventos/[id]/utileros/[utileroId] (nuevo) — sacar un utilero del evento
- Borra todas sus `DiaUtilero` del evento y su `UtileroEnEvento`, en una transacción.
- **Permiso**: ADMIN o `planillaUtilerosEliminar`. Si tiene anticipo o
  transferencia > 0 (en `UtileroEnEvento` o legacy en alguna `DiaUtilero`),
  además `planillaUtilerosRegistrarPagos`; si tiene efectivo > 0 en cualquiera
  de las dos, solo ADMIN. Mismo criterio que `DELETE /api/dias-utilero/[id]`.
- Bloquea la fila del Evento (`bloquearEventoParaTareas`), como el resto de las
  escrituras de tareas.
- 404 si el utilero no está en el evento.
- **200**: `{ "ok": true, "borrados": { "tareas": number, "pagos": 0 | 1 } }`.

### GET /api/utileros (cambiado)
Catálogo con tarifas. Antes lo veía cualquier usuario logueado; ahora ADMIN,
`navUtilerosCatalogo`, `planillaUtilerosAgregar` o `planillaUtilerosEditarTareas`.

## Eventos

### PUT /api/eventos/[id] (cambiado)
- Admin: igual que antes (cualquier campo de `validarEvento`).
- No admin: permitido solo si **todas** las claves del body están habilitadas:
  `tipoCambioUsd` (permiso `eventoEditarTipoCambio`) y/o `diasArmado` (1 o 2,
  permiso `planillaUtilerosEditarDiasArmado`). Cualquier otra clave → 403.
- Deja auditoría (entidad `EVENTO`, con valores anterior y nuevo).
- **200**: admin → el `Evento` actualizado; no admin → solo `{ id, ...camposEditados }`
  (la fila completa trae montos que el empleado puede no tener permiso de ver).

### DELETE /api/eventos/[id] (cambiado)
Mismo contrato (solo ADMIN, 409 si tiene movimientos). Ahora bloquea el evento
dentro de una transacción y deja auditoría `EVENTO / ELIMINAR`.

## Reportes

### GET /api/reportes (cambiado)
- Permiso: `navReportes` (antes, lista fija de emails).
- Utileros: se atribuyen solo por **fecha del evento** (antes también por
  `createdAt`, y una tarea podía caer en otro período).

### GET /api/reportes/rendicion (cambiado)
- Permiso: `navReportes`.
- `detalle.pagos[]` incluye `tipoCambio` (TC propio del pago; `null` = TC del
  evento). El Excel de rendición ya lo leía.

## Usuarios (solo ADMIN)

### POST /api/usuarios (cambiado)
Igual que antes; `eventosPermisos` se sanea (solo claves conocidas y booleanas)
y se audita el alta. Un ADMIN nuevo se crea con `navReportes: false`: Finanzas
no viene con el rol (como con la lista de emails anterior).

### PATCH /api/usuarios/[id] (ampliado)
- **Body** (opcionales, al menos uno):
  - `eventosPermisos`: objeto **parcial** `{ clave: boolean }`, se mezcla con lo
    guardado; claves desconocidas se ignoran. A un ADMIN solo se le puede
    cambiar `navReportes` (otra clave → 400). Aplica en el próximo request del
    usuario, sin re-login. Nadie cambia sus propios permisos (400) y `navReportes`
    solo lo otorga o lo quita quien ya lo tiene (403).
  - `role`: `"ADMIN" | "EMPLEADO"`. Corta las sesiones del usuario. Al promover
    a ADMIN sin `navReportes` guardado ni enviado, queda en `false`.
  - `activo`: `boolean`. `false` = no puede entrar y su sesión se corta en el
    próximo request; `true` = reactivar (si no tiene contraseña, generar
    acceso con `POST /api/usuarios/[id]/acceso-temporal`).
- Un admin no puede cambiarse el rol ni desactivarse a sí mismo (400). Siempre
  tiene que quedar un ADMIN activo (409).
- **200**: `{ "ok": true, "usuario": { "id", "role", "activo" } }`.

### POST /api/usuarios/[id]/acceso-temporal
Sin cambios de contrato; ahora se audita. Un usuario desactivado no puede usar
la clave en `/api/acceso-inicial` hasta que se lo reactive.

> La página de Usuarios lee la tabla con SQL propio: para mostrar el estado
> tiene que agregar la columna `"activo"` al SELECT.

---

## Permisos

Definidos en `src/lib/permisos.ts`. `null` guardado = defaults del rol. Los
ADMIN tienen todo en `true`, salvo `navReportes`, que se administra también
para ellos (la API lo guarda en `false` al crear o promover un admin).

| Clave | Qué habilita | Default empleado | Preset operativo |
|---|---|:---:|:---:|
| `navPresupuestos` | Menú y páginas de Presupuestos | **false** (antes true) | false |
| `verMontosPresupuesto` | Ver costos, precios y totales de presupuestos *(nuevo; lo aplica la sesión de presupuestos en sus APIs — hoy todavía no se chequea)* | false | false |
| `navProveedores` | Sección Proveedores, solo lectura (proxy + GET /api/proveedores) | false | false |
| `navUtilerosCatalogo` | Sección Utileros, solo lectura (proxy + GET /api/utileros) | false | false |
| `navReportes` | Finanzas y Reportes (reemplaza la lista de emails) | false | false |
| `eventoVerResumenTarjetas` | Evento: tarjetas resumen | true | false |
| `eventoVerGraficoGastos` | Evento: gráfico de gastos | true | false |
| `eventoVerDetallePresupuestoCobros` | Evento: detalle presupuesto y cobros | **false** (antes true) | false |
| `eventoVerTabIngresos` | Evento: pestaña Ingresos | true | false |
| `eventoEditarTipoCambio` | PUT evento con `tipoCambioUsd` | false | false |
| `eventoVerFlujoPesos` | Evento: flujo en pesos | true | false |
| `cajaChicaVer` | Ver y cargar caja chica | true | true |
| `cajaChicaEditar` | Corregir/eliminar caja chica *(nuevo)* | false | false |
| `cargaCompromisosProveedor` | Cargar, corregir y borrar cotizaciones | false | true |
| `verMovimientosProveedorDetalle` | Ver cada pago a proveedor | true | false |
| `registrarPagosProveedorMovimiento` | Registrar pagos a proveedores | true | false |
| `editarPagosProveedor` | Corregir pagos a proveedores *(nuevo)* | false | false |
| `eliminarPagosProveedor` | Eliminar pagos/cotizaciones | **false** (antes true) | false |
| `planillaUtilerosAgregar` | Agregar tareas de utileros | false | true |
| `planillaUtilerosEditarTareas` | Editar monto/días de tareas (y pisar una existente) | false | true |
| `planillaUtilerosEditarDiasArmado` | PUT evento con `diasArmado` | false | false |
| `planillaUtilerosVerPagosDetalle` | VER anticipo/transferencia/efectivo | true | false |
| `planillaUtilerosRegistrarPagos` | ESCRIBIR anticipo/transferencia/efectivo *(nuevo)* | false | false |
| `planillaUtilerosEliminar` | Eliminar tareas / sacar utilero del evento *(nuevo)* | false | false |

Eliminado: **`navUsuarios`** — Usuarios es solo ADMIN (desde ahí se pueden dar
todos los demás permisos, así que no se delega).

Cobros (Ingreso): alta, corrección y baja siguen siendo solo ADMIN, sin permiso delegable.

### Helpers para la UI (client-safe, `src/lib/permisos.ts`)

```ts
seccionesVisibles(session.user)
// → { presupuestos, cajaChica, finanzas, reportes, proveedores, utileros, usuarios }: boolean
puedeVerSeccion(session.user, "proveedores")   // boolean
seccionDeRuta("/utileros")                     // "utileros" | "soloAdmin" | null
puedeVerFinanzas(session.user)                 // src/lib/acceso-finanzas.ts, = navReportes
```

El proxy (`src/proxy.ts`) ya redirige a `/` según `seccionDeRuta` +
`puedeVerSeccion`. Las páginas `/proveedores` y `/utileros` todavía chequean
`role === "ADMIN"` por su cuenta: para que `navProveedores` /
`navUtilerosCatalogo` lleguen a la pantalla, tienen que pasar a
`puedeVerSeccion(...)` y ocultar los botones de edición a no-admins (las APIs
de escritura del catálogo siguen siendo solo ADMIN).

### Moneda de utileros

Todo lo de utileros es **ARS**: tarifas, monto de tareas, anticipo,
transferencia y efectivo. La API fija `metodoTransferencia = "TRANSF_ARS"` y
`metodoEfectivo = "EFECTIVO_ARS"`; no hay carga en USD.
