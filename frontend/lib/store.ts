/**
 * @deprecated — ARCHIVO NO UTILIZADO
 *
 * Este store in-memory fue el placeholder original antes de integrar
 * la API real con SQLite. Ningún componente lo importa actualmente.
 * Se conserva solo como referencia histórica. No lo importes en
 * código nuevo; usa las rutas de API (/api/*) y los tipos de lib/api.ts.
 */

// In-memory data store matching the API contract.
// Replace with a real database when ready.

export interface Category {
  id: number
  name: string
  type: 'income' | 'expense'
}

export interface Transaction {
  id: number
  amount_decimal: number
  type: 'income' | 'expense'
  description: string
  date: string // YYYY-MM-DD
  category_name: string
}

export const categories: Category[] = [
  { id: 1, name: 'Alimentación', type: 'expense' },
  { id: 2, name: 'Transporte', type: 'expense' },
  { id: 3, name: 'Vivienda', type: 'expense' },
  { id: 4, name: 'Entretenimiento', type: 'expense' },
  { id: 5, name: 'Salud', type: 'expense' },
  { id: 6, name: 'Salario', type: 'income' },
  { id: 7, name: 'Freelance', type: 'income' },
  { id: 8, name: 'Inversiones', type: 'income' },
]

// Module-level singleton so data persists across requests during dev
const globalStore = globalThis as unknown as {
  __transactions?: Transaction[]
  __nextId?: number
}

if (!globalStore.__transactions) {
  globalStore.__transactions = [
    { id: 1, amount_decimal: 5000, type: 'income', description: 'Salario mensual', date: '2026-07-01', category_name: 'Salario' },
    { id: 2, amount_decimal: 15.5, type: 'expense', description: 'Cena', date: '2026-07-06', category_name: 'Alimentación' },
    { id: 3, amount_decimal: 850, type: 'expense', description: 'Renta departamento', date: '2026-07-02', category_name: 'Vivienda' },
    { id: 4, amount_decimal: 45.2, type: 'expense', description: 'Gasolina', date: '2026-07-04', category_name: 'Transporte' },
    { id: 5, amount_decimal: 320, type: 'income', description: 'Proyecto freelance', date: '2026-06-28', category_name: 'Freelance' },
    { id: 6, amount_decimal: 4800, type: 'income', description: 'Salario mensual', date: '2026-06-01', category_name: 'Salario' },
    { id: 7, amount_decimal: 120.75, type: 'expense', description: 'Supermercado', date: '2026-06-15', category_name: 'Alimentación' },
    { id: 8, amount_decimal: 60, type: 'expense', description: 'Cine y cena', date: '2026-06-20', category_name: 'Entretenimiento' },
    { id: 9, amount_decimal: 4800, type: 'income', description: 'Salario mensual', date: '2026-05-01', category_name: 'Salario' },
    { id: 10, amount_decimal: 950.3, type: 'expense', description: 'Gastos del mes', date: '2026-05-18', category_name: 'Vivienda' },
  ]
  globalStore.__nextId = 11
}

export function getTransactions(): Transaction[] {
  return [...globalStore.__transactions!].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
}

export function addTransaction(input: {
  description: string
  amount_decimal: number
  type: 'income' | 'expense'
  category_id: number
  date: string
}): Transaction {
  const category = categories.find((c) => c.id === input.category_id)
  const transaction: Transaction = {
    id: globalStore.__nextId!++,
    amount_decimal: input.amount_decimal,
    type: input.type,
    description: input.description,
    date: input.date,
    category_name: category?.name ?? 'Sin categoría',
  }
  globalStore.__transactions!.push(transaction)
  return transaction
}

export function getSummary() {
  const transactions = globalStore.__transactions!
  const total_income = round2(
    transactions.filter((t) => t.type === 'income').reduce((sum, t) => sum + t.amount_decimal, 0),
  )
  const total_expense = round2(
    transactions.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount_decimal, 0),
  )
  return { total_income, total_expense, balance: round2(total_income - total_expense) }
}

export function getMonthlySummary() {
  const byMonth = new Map<string, { income: number; expense: number }>()
  for (const t of globalStore.__transactions!) {
    const month = t.date.slice(0, 7)
    const entry = byMonth.get(month) ?? { income: 0, expense: 0 }
    if (t.type === 'income') entry.income += t.amount_decimal
    else entry.expense += t.amount_decimal
    byMonth.set(month, entry)
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, { income, expense }]) => ({
      month,
      income: round2(income),
      expense: round2(expense),
    }))
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}
