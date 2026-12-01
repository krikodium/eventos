# Sistema de UI

Guía corta para las sesiones de área. Todo vive en `src/app/globals.css`,
`src/components/ui/` y `src/components/layout/`. Lineamiento general en
`REDISENO-UI-TODO.md`: sobrio, amplio, consistente, pocos contenedores
anidados, títulos fuera de las superficies, color solo para estados reales.

## Reglas en una línea

- Una página = `<AppShell>` + `<PageHeader>` + secciones con `<SectionHeading>` **fuera** de una `.surface`.
- No anides superficies. Si adentro de una `.surface` necesitás separar, usá divisores (`divide-y`, `.surface-header`, `.surface-footer`).
- Métricas: una `<KpiBand>`, nunca una grilla de tarjetas.
- Color: acento violeta = acción principal, navegación activa y foco. Emerald / amber / rose = estado real (ok / atención / error). Nada de color decorativo (barras, gradientes, íconos de colores).
- Nada de `hover:-translate-y-*` ni sombras que crecen: el hover cambia color o borde.
- No pongas `focus:outline-none` sin dar otro foco igual de visible (igual el foco global le gana).
- Texto: nunca `text-neutral-300` o más claro. `neutral-400` es el más claro permitido (ayuda, íconos).

## Tokens

CSS variables en `:root` (`globals.css`):

| Token | Valor | Uso |
|---|---|---|
| `--background` | `#fafafd` | Fondo de la app |
| `--surface` | `#fff` | Fondo de superficies |
| `--surface-muted` | `#f4f4f8` | Fondos secundarios, barra mobile |
| `--surface-active` | `#eeedf9` | Ítem de navegación activo |
| `--border-subtle` / `--border-strong` | `#e8e8ef` / `#d5d4e0` | Borde de superficie / hover |
| `--surface-radius` | `16px` | Radio de toda superficie |
| `--surface-shadow` | sombra de 1px | Sombra de toda superficie |
| `--radius-control` | `12px` | Inputs y botones |
| `--control-h` / `--control-h-sm` | `44px` / `36px` | Alto de controles (normal / compacto) |
| `--focus-ring` | accent-600 | Anillo de foco (2px, offset 2px) |
| `--app-sidebar-w` | `16rem` | Ancho del sidebar (≥ lg) |
| `--app-header-h` | `3.5rem` mobile, `0` en ≥ lg | Alto del header pegajoso |
| `--app-max-w` | `1440px` | Ancho máximo del contenido |

Colores Tailwind:

- `neutral-*`: escala ajustada para AA. `400` (≥ 4.5:1) ayuda e íconos · `500` texto secundario · `600–700` cuerpo · `900–950` títulos · `≤ 300` solo bordes y fondos.
- `accent-*`: violeta (`accent-600` botón primario, `accent-700` texto/link activo).
- Estados: `emerald-*`, `amber-*`, `rose-*` (texto en `-700/-800`, fondos en `-50/-100`).

## Layout

### `<AppShell>` — `components/layout/app-shell.tsx`

```tsx
<AppShell>
  <PageHeader eyebrow="Gestión operativa" title="Eventos" description="…" actions={<Button href="/eventos/nuevo">Nuevo evento</Button>} />
  …
</AppShell>
```

Pone `Navbar` + `<main class="app-main">`. El ancho es **uno solo para toda la app**: centrado a la derecha del sidebar, máximo `--app-max-w`, padding `px-4 / sm:px-6 / lg:px-8`. No pongas `mx-auto max-w-*` en el contenido.
Las páginas que todavía usan `<Navbar /><main className="mx-auto max-w-7xl …">` reciben la misma regla por CSS (`.app-sidebar ~ main`), así que se ven igual; al migrarlas, cambialas por `<AppShell>`.

### Barras pegajosas — `.sticky-below-header`

Pestañas o filtros que se pegan arriba: `className="sticky-below-header …"` (top = `--app-header-h`, z-30). El header mobile es z-40. `SeccionesNav` hoy recibe el `top` por un puente en CSS (`nav[aria-label="Secciones del evento"]`); cuando la sesión de Detalle lo migre a `.sticky-below-header`, borrá el puente.

### `<PageHeader>` y `<SectionHeading>`

Ya existían. Título de página y títulos de sección, siempre fuera de la superficie.

## Clases CSS

| Clase | Para qué |
|---|---|
| `.surface` | **La** superficie: borde, radio 16, fondo blanco, sombra mínima. |
| `.surface-interactive` | Superficie clickeable: en hover cambia borde y fondo (no se levanta). |
| `.surface-header` / `.surface-footer` | Franja superior/inferior con divisor dentro de una `.surface` (`px-5`). |
| `.btn .btn-{primary,secondary,ghost,danger} [.btn-sm]` | Botones (mejor `<Button>`). Sirven directo en `<a>` o `<label>`. |
| `.icon-btn [.icon-btn-md] [.icon-btn-danger]` | Botón de ícono 36px / 44px (mejor `<IconButton>`). |
| `.field-label` `.field-hint` `.field-error` | Partes de un campo (mejor `<Field>`). |
| `.field` `.field-grow` `.field-narrow` `.field-auto` | Anchos de campo en filas flexibles (`.registro-row` o `flex flex-wrap gap-4`). |
| `.table-wrap` > `table.table` | Tabla: encabezado gris claro 12px, filas con divisor y hover. `td.num` alinea a la derecha con tabular-nums. |
| `.table-stack` | Agregalo a `table.table` para que debajo de `sm` cada fila se apile. Cada `<td>` lleva `data-label="Cliente"`; la celda principal lleva `data-primary` (va arriba, sin etiqueta). |
| `.kpi-band` > `.kpi` > `.kpi-label` + `.kpi-value` (+ `.kpi-hint`) | Banda de métricas sin componente. Columnas con `style={{"--kpi-cols": 5}}` o `--kpi-template`. |
| `.badge .badge-{neutral,accent,success,warning,danger}` | Chips de estado (mejor `<Badge>` / `<EstadoEventoBadge>`). |
| `.alert .alert-{info,warning,danger,success}` | Aviso en línea (mejor `<Alert>`). |
| `.section-eyebrow` | Texto chico en mayúsculas sobre un título (neutro). |
| `.segmented`, `.chip`, `.money-input`, `.scroll-x-limpio` | Sin cambios de uso. |
| `.skeleton-bone` | Hueso de skeleton (gris neutro, plano). |

Tabla apilada:

```tsx
<div className="table-wrap">
  <table className="table table-stack">
    <thead><tr><th>Evento</th><th>Fecha</th><th className="num">Total</th><th><span className="sr-only">Acciones</span></th></tr></thead>
    <tbody>
      <tr>
        <td data-primary>Casamiento Pérez</td>
        <td data-label="Fecha">12/12</td>
        <td data-label="Total" className="num">$ 1.200.000</td>
        <td><ActionMenu label="Acciones de Casamiento Pérez" items={…} /></td>
      </tr>
    </tbody>
  </table>
</div>
```

## Componentes (`src/components/ui/`)

### `Button` / `IconButton` — `button.tsx`

```tsx
<Button>Guardar</Button>
<Button variant="secondary" size="sm" icon={<DownloadIcon />}>Exportar</Button>
<Button href="/eventos/nuevo">Nuevo evento</Button>       // renderiza <Link>
<Button variant="danger" loading={borrando}>Eliminar</Button>
<IconButton label="Editar pago" onClick={editar}><EditIcon /></IconButton>
```

- `variant`: `primary` (una por zona) · `secondary` (apoyo) · `ghost` (terciaria, en tablas/barras) · `danger` (destructiva).
- `size`: `md` 44px (defecto) · `sm` 36px.
- `loading` muestra spinner y deshabilita. `type` por defecto es `"button"`: para enviar formularios pasá `type="submit"`.
- `IconButton`: `label` obligatorio (aria-label + title). 36px, `size="md"` 44px, `danger` para eliminar.
- `buttonClass({ variant, size })` devuelve las clases para usar en otro elemento.

### `ActionMenu` — `action-menu.tsx`

Menú de acciones por fila o "Más". Teclado completo (↑ ↓ Inicio Fin, Escape devuelve el foco), click afuera cierra, posición `fixed` (no lo recorta el scroll de la tabla).

```tsx
<ActionMenu
  label={`Acciones de ${evento.nombre}`}
  items={[
    { label: "Ver detalle", href: `/eventos/${evento.id}` },
    { label: "Duplicar", onSelect: duplicar },
    { type: "separator" },
    { label: "Eliminar", onSelect: eliminar, danger: true },
  ]}
/>
```

Usalo cuando una fila tiene más de una acción secundaria. Una sola acción → `IconButton` o `Button variant="ghost" size="sm"`. Opcionales: `trigger` + `triggerClassName` (otro disparador), `header` (contenido arriba), `align="start"`.

### `Dialog` — `dialog.tsx`

```tsx
<Dialog
  open={abierto}
  onClose={() => setAbierto(false)}
  title="Permisos de Ana"
  description="Qué puede ver y editar."
  size="md"                                // sm 420 · md 520 · lg 720
  footer={<><Button variant="secondary" size="sm" onClick={cerrar}>Cancelar</Button><Button size="sm" onClick={guardar}>Guardar</Button></>}
>
  …
</Dialog>
```

`<dialog>` nativo: foco atrapado, fondo inerte, Escape y click en el fondo cierran (`dismissible={false}` para bloquearlo mientras guarda), botón × con `aria-label="Cerrar"` (`showClose={false}` lo saca), el foco vuelve a quien lo abrió.

Para confirmar algo: `useConfirm()` de `confirm-dialog.tsx` (misma API de siempre, ahora usa `Dialog`).

```tsx
const [confirmar, dialogo] = useConfirm();
if (!(await confirmar({ titulo: "¿Eliminar el pago?", detalle: "No se puede deshacer.", confirmar: "Eliminar", peligro: true }))) return;
return <>{dialogo}…</>;
```

### `EmptyState` — `empty-state.tsx`

```tsx
<EmptyState title="Todavía no hay eventos" description="Cargá el primero para registrar cobros y pagos." actions={<Button href="/eventos/nuevo">Nuevo evento</Button>} />
<EmptyState compact title="Sin pagos a proveedores" />   // dentro de tablas o pestañas
```

Va dentro de la superficie donde estaría la lista, no en una caja propia. Si hay una acción útil, ofrecela.

### `KpiBand` — `kpi-band.tsx`

```tsx
<KpiBand label="Resumen" items={[
  { label: "Eventos", value: 12 },
  { label: "Cobrado", value: "$ 1.240.000", hint: "ARS" },
  { label: "Resultado", value: "$ -80.000", tone: "negative" },
]} />
<KpiBand template="repeat(4,minmax(0,1fr)) minmax(0,1.6fr)" items={…} />   // una celda más ancha
```

Mobile: 2 columnas (la última ocupa el ancho si son impares). `tone` (`positive`/`negative`/`warning`) solo para estados reales.

### `Alert` — `alert.tsx`

```tsx
<Alert tone="danger">No se pudo guardar el pago.</Alert>
<Alert tone="warning" title="3 eventos fuera del total">Tienen pagos en USD sin tipo de cambio.</Alert>
```

Tonos `info | warning | danger | success`. `danger` se anuncia (`role="alert"`). Reemplaza a `.form-error` y a los avisos ámbar armados a mano.

### `Field` — `field.tsx`

```tsx
<Field label="Cliente" hint="Como figura en la factura" error={errores.cliente} required>
  <input name="cliente" />
</Field>
<Field label="Monto" className="field-narrow"><MontoInput … /></Field>
```

Une etiqueta, ayuda y error, y le pone al control `id`, `aria-describedby` y `aria-invalid`. Si el control es compuesto (no un único elemento), pasá `id` a `Field` y ponelo en el control.

### Otros que ya existían

`Badge` / `EstadoEventoBadge` (`estado-badge.tsx`), `Segmented`, `Select`, `Combobox`, `MontoInput`, `LoadingSpinner`, `LogoMark`, `PageSkeleton` (variantes `dashboard | list | form | detail | finance`, para los `loading.tsx`).

## Navegación

`Navbar` (`layout/navbar.tsx`): sidebar en escritorio; en mobile, barra con los accesos principales (44px, con estado activo y `aria-current`) y un menú **Más** con Administración, usuario y Cerrar sesión. Rol visible: "Administrador" o "Empleado".

## Deprecado (sigue funcionando; reemplazar al tocar cada área)

| Clase vieja | Usar |
|---|---|
| `.card`, `.panel`, `.finance-card`, `.registro` | `.surface` (+ `.surface-header` / `.surface-footer`) |
| `.card-interactive` | `.surface-interactive` |
| `.finance-action`, `.finance-action-primary` | `<Button variant="secondary">` / `<Button>` |
| botones ad-hoc `rounded-xl bg-accent-600 px-4 py-3 …` | `<Button>` |
| `.finance-text-link` | `<Button variant="ghost" size="sm">` o link con `text-accent-700` |
| `.label`, `.finance-label` | `<Field>` / `.field-label` (campos) · `.kpi-label` (métricas) |
| `.input` | nada: los inputs tienen estilo global |
| `.form-error` | `<Alert tone="danger">` |
| `.empty` | `<EmptyState>` |
| `.confirm-dialog*` | `<Dialog>` / `useConfirm()` |
| `.finance-section-title` | `<SectionHeading>` |
| `.finance-main` | `<AppShell>` (el ancho ya no depende de la clase) |
| `.cash-*` | `.surface` + `<KpiBand>` + `<Field>` |
| `<Navbar />` + `<main className="mx-auto max-w-* …">` | `<AppShell>` |

Cambios visibles que ya aplican a todo (sin tocar páginas):

- Se eliminó el hack que volvía "pastilla" a todo botón `bg-accent-600`: los botones ahora tienen el radio de su clase (los `.btn` usan 12px).
- Se eliminó la regla `!important` que forzaba `main` a ancho completo; el ancho es `--app-max-w` centrado.
- `.btn-secondary` y `.card-interactive` ya no se levantan en hover.
- Foco: anillo sólido de 2px en todo control; los campos de texto usan borde de 2px + halo.
- `text-neutral-400` / `-500` son más oscuros (AA).
- `.label` dejó de ser mayúsculas: ahora es igual a `.field-label`.
- `.section-eyebrow`, `.form-section` y los títulos de sección de rendición son neutros (antes violeta).
