import type { ScopedMutator } from 'swr'

/**
 * Claves SWR que dependen del conjunto de transacciones: cualquier alta,
 * edición o baja (incluidos aportes y reembolsos de metas) las invalida.
 */
export const DASHBOARD_KEYS = [
  '/api/transactions',
  '/api/summary',
  '/api/summary/monthly',
  '/api/summary/categories',
] as const

/** Revalida el dashboard completo, más las claves extra que se indiquen. */
export function revalidateDashboard(mutate: ScopedMutator, extraKeys: string[] = []) {
  return Promise.all([...DASHBOARD_KEYS, ...extraKeys].map((key) => mutate(key)))
}
