// Client-side types and helpers matching the API contract

export interface Summary {
  total_income: number
  total_expense: number
  balance: number
}

export interface MonthlySummary {
  month: string
  income: number
  expense: number
}

export interface Transaction {
  id: number
  amount_decimal: number
  type: 'income' | 'expense'
  description: string
  tags?: string
  date: string
  category_id: number
  category_name: string
  category_icon?: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  totalPages: number
}

export interface Category {
  id: number
  name: string
  type: 'income' | 'expense'
  icon?: string
  budget_limit?: number
}

export interface Subscription {
  id: number
  name: string
  amount_decimal: number
  type: 'income' | 'expense'
  category_id: number
  category_name: string
  category_icon?: string
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'yearly'
  next_date: string
  active: number
}

export interface Goal {
  id: number
  name: string
  target_amount: number // en centavos crudos de DB
  current_amount: number // en centavos crudos de DB
  target_amount_decimal: number
  current_amount_decimal: number
  icon?: string
  deadline?: string
  is_pinned?: number
}

/**
 * Lee el mensaje de error que devuelven las rutas de la API (`{ error }`).
 * Se usa en todos los `fetch` para no perder el detalle del servidor y acabar
 * mostrando un mensaje genérico al usuario.
 */
export async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null)
  const detail = body && typeof body.error === 'string' ? body.error : null
  return detail ? `${detail} (${res.status})` : `${fallback} (${res.status})`
}

export async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Error de conexión'))
  }
  return res.json()
}

// -------------------------------------------------------------------
// Singletons de Intl: se instancian una sola vez al cargar el módulo.
// Cada llamada reutiliza la misma instancia, evitando el coste de
// inicialización del entorno de localización en cada render.
// -------------------------------------------------------------------

const currencyFormatter = new Intl.NumberFormat('es-DO', {
  style: 'currency',
  currency: 'DOP',
  minimumFractionDigits: 2,
})

const monthFormatter = new Intl.DateTimeFormat('es', {
  month: 'short',
  year: 'numeric',
})

const dateFormatter = new Intl.DateTimeFormat('es', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

export function formatCurrency(amount: number): string {
  return currencyFormatter.format(amount)
}

export function formatMonth(month: string): string {
  const [year, m] = month.split('-')
  const label = monthFormatter.format(new Date(Number(year), Number(m) - 1, 1))
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function formatDate(date: string): string {
  const [year, m, d] = date.split('-')
  return dateFormatter.format(new Date(Number(year), Number(m) - 1, Number(d)))
}

