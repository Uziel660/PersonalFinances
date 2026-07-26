/** Clases compartidas de formularios, antes duplicadas en cada componente. */

export const inputClasses =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60'

/** Variante compacta (filas de tabla, edición en línea). */
export const compactInputClasses =
  'w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60'

/** Variante usada dentro de modales, con bordes y foco más marcados. */
export const modalInputClasses =
  'w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-ring/60 focus:outline-none focus:ring-2 focus:ring-ring/30'

export const modalLabelClasses =
  'block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5'
