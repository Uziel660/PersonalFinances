'use client'

import useSWR from 'swr'
import { Wallet, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react'
import { fetcher, formatCurrency, type Summary } from '@/lib/api'

export function SummaryCards() {
  const { data, error, isLoading } = useSWR<Summary>('/api/summary', fetcher)

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
        No se pudo cargar el resumen. Verifica tu conexión.
      </div>
    )
  }

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-xl border border-border bg-card" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {/* Balance Total — visually highlighted */}
      <article className="rounded-xl border border-primary/40 bg-primary/10 p-5 ring-1 ring-primary/20">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">Balance Total</p>
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/20 text-primary">
            <Wallet className="size-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
          {formatCurrency(data.balance)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Ingresos menos gastos</p>
      </article>

      {/* Total Ingresos */}
      <article className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">Total Ingresos</p>
          <span className="flex size-9 items-center justify-center rounded-lg bg-income/15 text-income">
            <TrendingUp className="size-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-3xl font-semibold tracking-tight text-income">
          {formatCurrency(data.total_income)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Acumulado histórico</p>
      </article>

      {/* Total Gastos */}
      <article className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">Total Gastos</p>
          <span className="flex size-9 items-center justify-center rounded-lg bg-expense/15 text-expense">
            <TrendingDown className="size-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-3xl font-semibold tracking-tight text-expense">
          {formatCurrency(data.total_expense)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Acumulado histórico</p>
      </article>
    </div>
  )
}
