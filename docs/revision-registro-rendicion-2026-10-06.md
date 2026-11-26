# Registro de movimientos, Rendición y TC por movimiento — 2026-10-06

## Qué cambió

- **Registro de pagos/cobros/caja/utileros** (`carga-rapida.tsx`): formulario
  siempre abierto en cada sección, un solo botón. Proveedor con combobox
  (tipeo + Tab/↑↓ + Enter), forma de pago Transferencia/Efectivo × ARS/USD,
  N° de factura habilitado solo con transferencia, Enter guarda y el foco
  vuelve al proveedor. Montos tipeados al estilo AR (`1.500.000,50`).
  Si el proveedor tiene una cotización abierta, el pago se imputa solo.
- **TC por movimiento**: cada cobro, pago o movimiento de caja en USD guarda
  el TC del día. Si falta, se avisa en el formulario y el movimiento queda
  marcado; el TC del evento pasa a ser solo respaldo.
- **Rendición** (`/reportes`): matriz rubros × eventos del año y vista por mes,
  todo en ARS, con export a Excel (Costo de ventas, Resumen mensual, Ingresos,
  Pagos, Utileros, Caja chica, con TC y monto en pesos por fila).
- **Eventos**: búsqueda en vivo sin "Aplicar", URL sincronizada, `/` enfoca,
  Enter abre si queda un solo resultado.
- Corrección: el detalle del evento sumaba montos USD y ARS como si fueran la
  misma moneda (cobrado, egresos, balance).

Migraciones aplicadas en Neon (idempotentes, columnas nullable):
`eventos-migration-factura-pagos.sql`, `eventos-migration-tc-por-movimiento.sql`.

## Auditoría financiera obligatoria

No hay `.claude/agents/security-auditor.md` en este repo ni plugin
`security-guidance` en la sesión. Se hizo la revisión explícita de los 7
puntos de la sección 3 de AGENTS.md. Es una revisión estática, no una
certificación.

1. **Autorización por recurso.** El lote valida permisos por tipo antes de
   escribir. **Corregido:** el lote dejaba crear *cotizaciones* a quien solo
   tenía permiso de registrar *pagos*; ahora cada rol exige su permiso.
   Rendición usa `puedeVerFinanzas`. Sigue sin haber asignación
   usuario↔evento (limitación previa).
2. **Inyección SQL.** Todo por Prisma con parámetros estructurados; las
   consultas crudas existentes usan `Prisma.sql` con placeholders. Las
   migraciones no reciben input.
3. **Precisión.** Los montos se parsean en el cliente sin float (texto →
   decimal) y en el servidor con `parseMontoPositivo` (centavos BigInt). Las
   sumas en ARS pasan por centavos enteros (`sumarImportesArsSeguro`).
   `monto × TC` se calcula en float y se redondea a centavos al sumar
   (`Math.round`, half-away-from-zero). Limitación previa: columnas `Float`.
4. **ARS/USD.** Cada movimiento USD lleva su TC; un TC en un movimiento ARS
   se rechaza. Las listas totalizan cada moneda por separado. Un evento con
   USD sin TC (ni propio ni de respaldo) se muestra pero queda fuera de los
   totales de la rendición y de cada mes, con aviso. Limitación previa:
   `presupuestoTotal` y utileros no tienen moneda; se asumen ARS.
5. **Atomicidad.** El lote escribe dentro de `prisma.$transaction`. El
   formulario se bloquea mientras guarda. Sin idempotencia ante reintentos de
   red (previo).
6. **Validación server-side.** `validarLote` (validadores propios; el
   proyecto no tiene Zod): factura solo con transferencia, ≤ 40 caracteres,
   cotización sin factura, TC válido solo en USD, sentido de caja estricto
   (antes un valor desconocido caía en EGRESO). **Corregido:** el `rubroId`
   lo mandaba el cliente; ahora se deriva del proveedor en la base, en el
   lote y en `/api/pagos-proveedor`, para que nadie pueda reclasificar un
   costo en la rendición.
7. **Audit trail.** Sin cambios: no hay `createdBy` ligado a la sesión en
   pagos, cobros ni caja. No alcanza para una auditoría confiable de quién
   cargó cada movimiento. Recomendado como trabajo aparte.

## Validación

- `npx tsc --noEmit` y `npx eslint src` sin errores.
- `npm run check:registro` (nuevo): parseo de montos AR, factura, lote,
  sentido de caja, TC por movimiento, matriz por evento y por mes.
- `npm run check:cartera` y `scripts/check-saldos-caja.ts` siguen OK.
- Verificación en navegador (sin guardar movimientos, la base es Neon):
  búsqueda en vivo, combobox con Tab/Enter, formato de monto, factura
  deshabilitada en efectivo, campo TC con equivalente en pesos, rendición por
  evento y por mes contra la API.

---

## Segunda pasada: revisión completa para uso (2026-10-06)

### Bugs corregidos

- **Alta de evento perdía datos.** El `POST /api/eventos` guardaba 6 campos y
  descartaba organizadora, localidad, presupuesto, N°, forma de pago,
  honorarios y viáticos. Ahora alta y edición comparten `validarEvento`.
- **Fechas corridas un día.** `new Date("2026-03-14")` se guardaba como
  medianoche UTC (= 13/03 en Argentina). Todas las fechas de calendario se
  guardan al mediodía UTC (`src/lib/fechas.ts`) y se rechazan fechas
  imposibles ("2026-02-30"). Los datos existentes (demo) no estaban afectados.
- **Montos "45.000" leídos como 45.** Inputs `type="number"` + `parseFloat`
  en tarifas de utileros, ítems/honorarios de presupuesto, líneas de sector y
  caja móvil. Ahora todos usan el parseo AR (`MontoInput` / `normalizarMontoAr`).
- **Crear evento desde presupuesto** no vinculaba el presupuesto y cada click
  creaba otro evento. Ahora vincula en una transacción y es idempotente.
- **Planilla de utileros** no sumaba "Día de evento" al total (sí lo hacían los
  informes) y tenía un segundo formulario de alta. Total = todas las tareas;
  alta solo desde el formulario de la sección.
- **Monedas mezcladas** en Estado de pagos (cobros USD + ARS) y en el gráfico
  de gastos (SQL crudo sin moneda). Ahora todo en ARS con TC por movimiento,
  con aviso de lo que no se puede convertir.
- **Caja chica del evento** mostraba "equivalente ARS" de una caja física.
  Ahora saldo por moneda, igual que la caja móvil.
- Errores que se perdían en `console.error`: planilla, días de armado,
  cotizaciones, generador y editor de presupuestos. Ahora se muestran.
- `confirm()`/`alert()` nativos reemplazados por un diálogo propio; borrar un
  sector de presupuesto ahora pide confirmación.

### Funciones que faltaban

- Proveedores y rubros: edición, baja segura (solo sin movimientos), CUIT
  validado, búsqueda en vivo, conteo de movimientos.
- Eventos: baja de un evento cargado por error (solo sin movimientos).
- Cotizaciones para empleados: combobox, moneda ARS/USD, errores visibles.

### Seguridad (sección 3, puntos afectados)

1. Autorización: `GET /api/eventos/[id]` devolvía cobros y pagos a cualquier
   usuario logueado; ahora solo ADMIN. `GET /api/eventos` ya no devuelve montos.
2. Validación server-side: utileros, tarifas, anticipos y días ya no aceptan
   `NaN`/negativos (`parseMontoNoNegativo`, `parseMontoOpcional`, `parseDias`);
   estado/tipo de evento validados; un pago solo se imputa a una cotización
   del mismo proveedor y moneda.
3. Inicio y Finanzas mostraban el error crudo de Prisma; ahora mensaje claro
   y el detalle queda en el log del servidor.

Pendiente (sin cambios): audit trail con usuario de sesión, columnas `Float`,
moneda de presupuesto/utileros asumida ARS, idempotencia ante reintentos.

### Código eliminado

`home-operativo-panel`, `home-operativo-insights`, `utileros-lista`,
`dia-utilero-form`, `ingreso-form`, `pago-proveedor-form`, `passwords.ts`,
helpers SQL que sumaban montos sin moneda, helpers de caja sin uso y
carpetas vacías de flujos de email retirados.

### Validación

- `tsc`, `eslint src scripts` y `next build` sin errores.
- `npm run check:registro` ampliado (fechas, eventos, proveedores, días,
  montos opcionales), `check:cartera` y `check-saldos-caja` OK.
- Navegador: todas las rutas 200; proveedores (editar/cancelar, búsqueda),
  alta de evento (validación), planilla, caja, presupuesto con `45.000`,
  caja móvil (+1.000 sobre "1.500" = 2.500,00). Sin escrituras en la base.
