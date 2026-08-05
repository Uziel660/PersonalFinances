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
  card_id?: number | null
  card_name?: string | null
  card_last_4?: string | null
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

import { authHeaders, handleUnauthorized } from './auth'

export async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { ...authHeaders() } })
  if (res.status === 401) {
    handleUnauthorized()
    throw new Error('Sesión expirada. Redirigiendo al login…')
  }
  if (!res.ok) {
    throw new Error(`Error de conexión (${res.status})`)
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

