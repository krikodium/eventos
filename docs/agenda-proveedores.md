# Agenda de proveedores y calendario

- Home: mes navegable con eventos; saldos por evento y cotización, vencidos, próximos 7 días y sin fecha. Los indicadores generales siguen mostrando el mes actual.
- Pagos: importe acordado, pagado, pendiente y excedente, con desglose efectivo/transferencia. El importe con factura es una parte de las transferencias, no otro total para sumar.
- Cada moneda se presenta separada. Pagos sin imputar se informan y no cancelan cotizaciones automáticamente.
- Fecha límite nullable en cotizaciones: alta por ambas vías y edición desde la agenda. No modifica la fecha de pagos realizados. Los registros anteriores quedan sin vencimiento.
- Registrar pago desde una deuda abre su evento y preselecciona cotización, proveedor y moneda. El monto queda a elección para permitir anticipos y pagos parciales.

## Base y publicación

Aplicada la migración aditiva `prisma/eventos-migration-vencimientos-proveedor.sql` en la base configurada. Ejecutarla también en cualquier otro entorno antes de desplegar este código. No se modificaron datos de negocio existentes ni se ejecutaron seeds.

## Auditoría financiera

Revisión independiente read-only con el subagente security_auditor de Codex. Este repo no tiene archivo propio `.claude/agents/security-auditor.md`.

1. Autorización: controles servidor por permisos globales de la aplicación; no existe asignación de usuarios a eventos en este modelo. Home no consulta ni serializa agenda para quien no ve/registra movimientos. Perfil cotizador conserva alta de cotizaciones sin recibir agenda financiera.
2. SQL: Prisma parametrizado. La lectura de cotizaciones ahora usa ORM en lugar de SUM double precision y no oculta fallas devolviendo deuda vacía.
3. Precisión: nuevas sumas y restas con Prisma.Decimal, redondeo HALF_UP explícito a dos decimales, strings para presentación exacta. Riesgo heredado: almacenamiento monetario Float existente; requiere una migración integral independiente para alcanzar la regla global de persistencia exacta. Este cambio no agrega campos de importes Float.
4. Dual currency: saldos y totales independientes ARS/USD; imputaciones verifican mismo evento, proveedor y moneda. No hay conversión implícita.
5. Atomicidad: alta, cambio de fecha límite y baja comparten transacción con su registro de auditoría.
6. Validación servidor: fechas estrictas de calendario; rechaza booleanos, números, objetos y fechas inexistentes. Fecha límite solo en cotizaciones. Se conservan validaciones de monto, método, factura e imputación.
7. Rastro: CREAR, VENCIMIENTO y ELIMINAR con usuario, fecha y detalle. Historial sin FK para conservar evidencia después de una eliminación; las modificaciones anteriores al cambio no se reconstruyen.

## Verificaciones

- TypeScript y ESLint de archivos tocados.
- `npx tsx scripts/check-agenda-proveedores.ts`: precisión decimal, ARS/USD, parciales, excedentes, pagos sin imputar y fechas inválidas.
- `npm run check:registro`: regresión del registro y la rendición.
- HTTP local autenticado: home, detalle, perfil cotizador, fechas inválidas preservando datos, permisos 401/403. Sin alta de pagos de prueba ni cambios a cuentas.

- Build de producción (`npx next build`) completado correctamente.
- Revisión visual del HTML renderizado en tamaño reducido y escritorio. La interacción autenticada se verificó por HTTP; el navegador de revisión no tenía sesión iniciada.
