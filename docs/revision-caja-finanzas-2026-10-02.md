# Revisión de Caja chica y Finanzas — 2026-10-02

Rediseño inspirado en la referencia visual: superficies blancas, acento violeta,
acciones compactas, formulario integrado e historial lateral adaptable al móvil.
Los saldos de caja se muestran por moneda nativa. Finanzas conserva la conversión
y los filtros de cartera existentes. No se modificaron endpoints ni el esquema.

## Auditoría financiera obligatoria

Este repositorio no tiene `.claude/agents/security-auditor.md` y no hay un
plugin `security-guidance` disponible en esta sesión. Se realizó la revisión
explícita de los siete puntos prevista en la sección 9.3 de AGENTS.md.
Es una revisión estática del flujo afectado, no una certificación del sistema.

1. **Autorización por recurso.** Caja exige sesión y permiso `cajaChicaVer` o
   rol ADMIN en servidor. Finanzas conserva su lista explícita de identidades
   autorizadas. El POST existente exige permisos por tipo de movimiento y la
   existencia del evento. El modelo actual permite acceso a todos los eventos
   a quien tiene permiso de caja: no hay una comprobación de asignación por
   usuario/evento. No se puede afirmar aislamiento por recurso si fuera requerido.
2. **Inyección SQL.** La consulta afectada usa `prisma.evento.findMany` con
   parámetros estructurados; no concatena SQL ni incorpora input en SQL crudo.
3. **Precisión.** El nuevo saldo acumula con `Prisma.Decimal`, devuelve strings
   de dos decimales y documenta redondeo half-up al final. Rechaza montos no
   finitos y totales fuera del rango seguro. Los incrementos del formulario
   suman centavos BigInt. Limitación previa: `CajaChicaEvento.monto` y otros
   montos del esquema son Float. No se migró su persistencia en este rediseño.
4. **ARS/USD.** Corregida la suma nominal de monedas distintas en Caja chica.
   Saldos independientes ARS/USD; historial y confirmación indican moneda.
   No se necesita TC para estos saldos nativos. Finanzas sigue convirtiendo con
   el TC del evento y excluye eventos con conversión pendiente; ahora también
   se destaca esta exclusión encima del resumen. Métodos inválidos fallan de
   manera explícita, con compatibilidad ARS para registros legacy sin método.
5. **Atomicidad.** El POST existente escribe el lote dentro de
   `prisma.$transaction`. El rediseño conserva ese endpoint; no introduce
   nuevas escrituras. Formulario y selector se deshabilitan durante el envío.
   El endpoint no ofrece idempotencia frente a reintentos de red.
6. **Validación server-side.** Se conserva `validarLote`, que valida monto,
   método, fecha y encargado antes de escribir. Usa validadores propios, no
   Zod. El formulario reutiliza `parseMontoPositivo`; su validación no sustituye
   la del servidor. El validador existente normaliza sentidos desconocidos a
   EGRESO; sería preferible rechazarlos en un endurecimiento del endpoint.
7. **Audit trail.** Limitación previa: la caja guarda fecha y
   `empleadaEncargada`, pero este último proviene del payload. No tiene
   `createdBy` ligado a la sesión ni fecha de creación inmutable. No alcanza
   para una auditoría confiable de quién registró un movimiento.

Las limitaciones de persistencia, autorización por evento, idempotencia y
trazabilidad requieren trabajo específico de backend; no quedan resueltas
por este cambio visual.

## Validación

- `npx tsc --noEmit`.
- ESLint de los archivos TypeScript modificados.
- `npm run check:cartera`: filtros, acceso a Finanzas, conversiones y TC pendiente.
- `npx tsx scripts/check-saldos-caja.ts`: saldos separados, centavos, legado,
  vacío, negativos, redondeo, moneda inválida, NaN, infinito y overflow.
- No se insertaron movimientos financieros durante las comprobaciones.
- Verificación visual de pantallas autenticadas pendiente: los navegadores
  disponibles redirigen al login de localhost:3001.


## Extensión del tema a toda la aplicación

A pedido del usuario, el tema ahora se define en los tokens globales de
`globals.css` y la clase `app-theme` del layout raíz. Incluye navegación,
Inicio, Eventos, Presupuestos, Proveedores, Utileros, Usuarios, Reportes,
Caja chica, Finanzas, login y activación. Se migraron los acentos explícitos,
selectores, gráficos, controles y tarjetas; las alertas conservan su semántica.

La extensión modifica estilos y `aria-current` de navegación. No agrega ni
modifica cálculos, queries, endpoints, permisos, payloads o persistencia.
La revisión financiera de siete puntos anterior y sus limitaciones siguen
vigentes para el cambio acumulado.

Validación adicional: TypeScript y ESLint de toda la aplicación. Login
inspeccionado en navegador a 1280×720 y 390×844; controles y acción principal
visibles, sin desbordes aparentes. Las rutas autenticadas siguen pendientes
de revisión visual con sesión iniciada.
