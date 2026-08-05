'use client'

import useSWR from 'swr'
import { Wallet, TrendingUp, TrendingDown, AlertCircle, ShieldCheck } from 'lucide-react'
import { fetcher, formatCurrency, type Summary } from '@/lib/api'

export function SummaryCards() {
  const { data, error, isLoading } = useSWR<Summary>('/api/summary', fetcher)

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive font-mono">
        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
        No se pudo cargar el resumen. Verifica tu conexión.
      </div>
    )
  }

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-card/10 lg:col-span-2" />
        <div className="flex flex-col gap-4 lg:col-span-1">
          <div className="h-20 animate-pulse rounded-xl border border-border bg-card" />
          <div className="h-20 animate-pulse rounded-xl border border-border bg-card" />
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Balance Mensual — 2/3 Asymmetrical Gold Ledger Card */}
      <article className="relative overflow-hidden rounded-2xl ledger-gold-card p-6 lg:col-span-2">
        <div className="absolute -right-8 -bottom-8 opacity-5 text-accent pointer-events-none select-none">
          <Wallet className="size-48" aria-hidden="true" />
        </div>
        
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg border border-[var(--border-gold)] bg-card/30 text-accent shadow-xs">
              <Wallet className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-mono tracking-widest uppercase text-accent/80">LIBRO CONTABLE</p>
              <h2 className="text-lg font-serif-title tracking-wide text-foreground">Balance Mensual</h2>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-income/30 bg-income/10 px-2.5 py-0.5 text-[10px] font-mono text-income">
            <ShieldCheck className="size-3" /> Verificado
          </span>
        </div>
        
        <div className="mt-6 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-t border-[var(--border-gold)] pt-4">
          <div>
            <p className="text-4xl sm:text-5xl font-serif-title font-medium tracking-tight text-foreground">
              {formatCurrency(data.balance)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground font-sans">
              Ingresos netos tras deducción de gastos este período
            </p>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-mono uppercase text-muted-foreground block">ESTADO</span>
            <span className={`text-sm font-mono font-semibold ${data.balance >= 0 ? 'text-income' : 'text-expense'}`}>
              {data.balance >= 0 ? 'SUPERÁVIT' : 'DÉFICIT'}
            </span>
          </div>
        </div>
      </article>
      
      {/* Income & Expense Stack — 1/3 Column */}
      <div className="flex flex-col gap-4 lg:col-span-1">
        {/* Total Ingresos */}
        <article className="flex-1 rounded-xl ledger-ink-card p-4 transition-all hover:border-income/40">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-mono uppercase tracking-wider text-income/90">Total Ingresos</p>
            <span className="flex size-7 items-center justify-center rounded-md bg-income/20 text-income">
              <TrendingUp className="size-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-serif-title font-semibold text-income">
            {formatCurrency(data.total_income)}
          </p>
        </article>
        
        {/* Total Gastos */}
        <article className="flex-1 rounded-xl ledger-ink-card p-4 transition-all hover:border-expense/40">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-mono uppercase tracking-wider text-expense/90">Total Gastos</p>
            <span className="flex size-7 items-center justify-center rounded-md bg-expense/20 text-expense">
              <TrendingDown className="size-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-serif-title font-semibold text-expense">
            {formatCurrency(data.total_expense)}
          </p>
        </article>
      </div>
    </div>
  )
}

