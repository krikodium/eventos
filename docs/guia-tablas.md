# Guía de tablas y densidad — Eventos

Complementa `docs/sistema-ui.md`. Las reglas salen de autores de referencia en diseño de
información. Abajo de cada principio está cómo se aplica acá, con las clases que existen
en `globals.css`.

## 1. Principios (de dónde sale cada regla)

| Principio | Fuente | Qué significa para nosotros |
|---|---|---|
| **Proporción datos/tinta** | Edward Tufte, *The Visual Display of Quantitative Information* (1983) | Cada línea, fondo o borde que no transmite un dato compite con los datos. Sacamos las grillas verticales, las cajas dentro de cajas y los fondos de color decorativos. |
| **Menos "chartjunk"**, conservar la estructura | Tufte, *Envisioning Information* (1990), "small multiples" y "1 + 1 = 3" | Dos líneas juntas crean un tercer elemento visual: el espacio entre ellas. Los separadores se dejan solo entre filas y con el gris más claro que todavía se lea. |
| **Las tablas se leen, los gráficos se miran** | Stephen Few, *Show Me the Numbers* (2004/2012), capítulos de diseño de tablas | La tabla sirve para buscar valores exactos y comparar en fila. Números a la derecha con dígitos tabulares. Encabezados alineados igual que su columna. Agrupar con espacio en blanco antes que con líneas. Totales separados visualmente del detalle. |
| **Jerarquía por peso y color, no por tamaño** | Adam Wathan y Steve Schoger, *Refactoring UI* (2018) | Dentro de una celda, el dato principal va en `neutral-900` y la información secundaria en una segunda línea `text-xs neutral-500`, sin agrandar nada. Así se ahorran columnas. Las etiquetas de los encabezados pesan menos que los datos. |
| **Tipografía para lectura de cifras** | Matthew Butterick, *Practical Typography* | Dígitos tabulares (`tabular-nums`) en toda columna numérica. Nada de MAYÚSCULAS largas sin interletrado. Medida cómoda (texto largo truncado con `title`, no con wrap de 4 líneas). |
| **Grilla y ritmo** | Josef Müller-Brockmann, *Grid Systems in Graphic Design* (1981) | Un solo ritmo vertical: las filas de una tabla tienen el mismo alto en toda la app (`py-3` normal, `py-2` compacta). El padding horizontal es idéntico en el encabezado, el cuerpo y el pie, para que las columnas "caigan" a plomo. |
| **Proximidad y región común (Gestalt)** | Wertheimer; aplicado en Dona Wong, *The Wall Street Journal Guide to Information Graphics* (2010) | Lo que va junto se agrupa con cercanía (fila de grupo, subtotal) y no con bordes nuevos. Lo que es un estado (pagado, vencido) lleva color semántico. Lo que no es un estado, no lleva color. |
| **Reconocer antes que recordar** | Jakob Nielsen, *10 Usability Heuristics* | La moneda viaja con el monto en la misma celda (`US$ 1.200`, `$ 850.000`). El usuario no tiene que acordarse de qué moneda era la columna. |

## 2. Reglas concretas

### Estructura
1. **Una tabla = una superficie.** Se usa `.table-wrap > table.table`. El título va afuera, con `SectionHeading`. No se mete una tabla dentro de una `.surface` que además tiene su propio borde.
2. **Sin líneas verticales.** Solo hay divisores horizontales entre filas (`neutral-100`). El encabezado se separa con `neutral-200`.
3. **Grupos con fila de grupo** (`tr.table-group`), no con tablas separadas. Va con el texto en `neutral-500` 12px y el subtotal a la derecha si aplica.
4. **Totales en `<tfoot>`**, con `font-semibold`, `neutral-950` y borde superior `neutral-300`. Nunca un total como fila más del `tbody`.

### Columnas
5. **Texto a la izquierda, números a la derecha y estados al centro o a la izquierda.** El encabezado de cada columna se alinea igual que sus datos (`th.num`).
6. **Combinar en vez de agregar columnas.** El dato principal arriba y el secundario abajo con `.cell-sub`. Por ejemplo, el proveedor arriba y el rubro abajo. La fecha y el método. El evento y el cliente. Una tabla de 9 columnas casi siempre se lee mejor con 6.
7. **La moneda va pegada al monto,** con el prefijo de `formatMonto`. Las monedas distintas nunca se suman en una celda: si hay ARS y USD, se usan dos columnas o dos líneas. El tipo de cambio, cuando importa, va como `.cell-sub` debajo del monto USD (`TC 1.180`).
8. **Los ceros y los vacíos se atenúan.** `—` con `.cell-muted`. Un cero no debería pesar lo mismo que un monto real (Few: el ojo tiene que ir a lo que tiene valor).
9. **Ancho:** la columna principal es elástica y las demás `whitespace-nowrap`. El texto largo se trunca con `.cell-truncate` y `title={texto}`.
10. **La columna de acciones va última y sin título visible** (`<span className="sr-only">Acciones</span>`), con `ActionMenu`. Nada de íconos sueltos que aparecen solo en hover: no se ven en pantallas táctiles.

### Densidad
11. **Normal (`.table`)** para listas de navegación, como eventos, proveedores y usuarios. **Compacta (`.table-compact`)** para planillas de trabajo y conciliaciones, como movimientos, pagos y utileros. Se elige una por tabla, nunca mezcladas.
12. **Encabezado pegajoso** (`.table-wrap.is-scroll`) en tablas de más de ~15 filas: el usuario no pierde qué es cada columna.

### Color y estado
13. **El color es solo para estados reales:** pagado (emerald), por vencer (amber), vencido o error (rose). Las filas no van cebradas. El hover se deja en `neutral-50`.
14. **Los números negativos y los saldos en contra** van en `rose-700` y con signo. Nunca se marcan solo con color.

### Mobile
15. **Debajo de `sm`, `.table-stack`.** Cada fila es un bloque, la celda `data-primary` va arriba y el resto va con `data-label`. Las planillas anchas (utileros) mantienen el scroll horizontal **dentro** del `.table-wrap`, con la primera columna sticky y con fondo.

## 3. Checklist por tabla

- [ ] El título está fuera de la superficie y hay una sola superficie.
- [ ] No hay líneas verticales, fondos decorativos ni cajas anidadas.
- [ ] Los números están a la derecha, con `tabular-nums` y la moneda en la misma celda.
- [ ] Los encabezados se alinean igual que su columna.
- [ ] La información secundaria está en `.cell-sub` y no en columnas propias.
- [ ] Ceros y vacíos con `.cell-muted`.
- [ ] Los totales están en `<tfoot>`, nunca sumando monedas distintas.
- [ ] Las acciones están en `ActionMenu`, visibles sin hover.
- [ ] La densidad es la correcta (normal o compacta).
- [ ] A 360px no hay desborde de página (`.table-stack` o scroll interno).
- [ ] El estado vacío es un `EmptyState compact`.

## 4. Inventario

| Tabla | Archivo | Densidad | Aplicado y pendientes |
|---|---|---|---|
| Cobros del evento | `eventos/evento-detalle.tsx` | compacta | ~~Fecha y método juntos, totales ARS/USD en el pie~~. |
| Resumen de movimientos | `eventos/resumen-movimientos-evento.tsx` | compacta | ~~Grupos por fuente, subtotales por moneda, saldo cronológico~~. |
| Pagos a proveedores | `eventos/pagos-proveedores.tsx` | compacta | ~~Proveedor y rubro juntos, TC bajo el monto USD~~. |
| Compromisos de proveedor | `eventos/compromisos-proveedor-empleado.tsx` | compacta | ~~Estado como Badge~~. Pendiente: saldo por cotización. La vista operativa recibe el monto acordado y el estado. |
| Estado de proveedores | `eventos/estado-proveedores-evento.tsx` | compacta | ~~Barra de progreso plana y totales por moneda~~. |
| Caja chica | `eventos/caja-chica-form.tsx` | compacta | ~~Ingresos y egresos con signo, saldos por moneda~~. |
| Gastos del evento | `eventos/resumen-gastos-evento.tsx` | normal | ~~Rubros como grupos~~. |
| Planilla de utileros | `eventos/planilla-utileros.tsx` | compacta | ~~Primera columna fija, ceros atenuados~~. |
| Calendario (lista) | `dashboard/calendario-eventos.tsx` | normal | ~~Agenda de día y mes en tabla con grupos por fecha~~. |
| Proveedores | `proveedores/proveedores-manager.tsx` | normal | ~~Contacto debajo del proveedor. Rubros con el mismo patrón~~. |
| Usuarios | `usuarios/usuarios-manager.tsx` | normal | ~~Rol debajo del usuario, estado como Badge~~. |
| Rendición | `reportes/rendicion-view.tsx` | compacta | ~~Matriz con clases comunes, rubros agrupados y totales en el pie~~. |
| Reportes | `reportes/reportes-view.tsx` | normal | ~~Evento y cliente juntos, pie en ARS con los totales del período~~. |
