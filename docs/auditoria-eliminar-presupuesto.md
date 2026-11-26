# Auditoría: eliminación de presupuestos libres

Revisión explícita exigida por AGENTS.md. El proyecto no contiene el subagente
`security-auditor` en `.claude/agents/`.

Alcance: nuevo DELETE `/api/presupuestos/[id]`, botón de la tabla de presupuestos
libres y permiso recibido desde la página del servidor.

1. **Autorización por recurso:** se exige sesión y rol ADMIN en el servidor.
   La aplicación usa administración global; no hay pertenencia por usuario en
   Presupuesto. Solo se eliminan registros con `eventoId: null`. La condición
   se verifica nuevamente en la escritura para evitar una vinculación concurrente.
   Usuarios empleados no reciben el botón y tampoco pueden ejecutar el endpoint.
2. **Inyección SQL:** se usa Prisma con filtros tipados; no hay SQL concatenado.
3. **Precisión numérica:** la eliminación no recibe, convierte ni calcula montos.
   El esquema existente usa Float en presupuestos y líneas: es deuda previa,
   no corregida por este cambio.
4. **Dual currency:** no se recalculan ni convierten importes. Se elimina el
   presupuesto completo con sus líneas, incluidas sus monedas.
5. **Atomicidad:** una única eliminación condicionada; las relaciones existentes
   de sectores y líneas usan `onDelete: Cascade`. No se ejecutan borrados parciales
   desde el cliente. La condición de escritura protege contra la asignación
   concurrente de un evento.
6. **Validación server-side:** rol, origen exacto de la petición, identificador no
   vacío de longitud máxima 128, existencia y ausencia de evento. No recibe cuerpo
   ni importes que validar. Se rechaza también una petición sin Origin.
7. **Audit trail:** después del borrado se emite un registro JSON con acción,
   presupuestoId, usuarioId y fecha ISO. Limitación: es un log de servidor, no un
   registro transaccional persistido en la base; su conservación depende del hosting.

Verificación: ESLint y TypeScript sin errores. Ocho pruebas del handler con
dependencias simuladas cubren sesión ausente, empleado, origen externo/ausente,
registro inexistente, vinculado, vinculación concurrente y eliminación exitosa
con registro y revalidación. No se borraron datos reales durante las pruebas.
La revisión visual autenticada sigue pendiente por falta de sesión en el navegador.
