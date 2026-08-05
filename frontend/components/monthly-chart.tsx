'use client'

import useSWR from 'swr'
import { AlertCircle } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetcher, formatCurrency, formatMonth, type MonthlySummary } from '@/lib/api'

const INCOME_COLOR = 'oklch(0.72 0.19 150)'
const EXPENSE_COLOR = 'oklch(0.65 0.22 25)'

export function MonthlyChart() {
  const { data, error, isLoading } = useSWR<MonthlySummary[]>('/api/summary/monthly', fetcher)
  
  return (
    <section className="flex h-full flex-col rounded-xl border border-border bg-card/20 p-5 shadow-sm backdrop-blur-xs">
      <header className="mb-4 pb-2 border-b border-border">
        <span className="text-[10px] font-mono tracking-widest uppercase text-accent/80">FLUJO DE CAJA</span>
        <h2 className="text-base font-serif-title tracking-wide text-foreground">Histórico Mensual</h2>
      </header>
      
      {error ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          No se pudo cargar el gráfico.
        </div>
      ) : isLoading || !data ? (
        <div className="h-72 flex-1 animate-pulse rounded-lg bg-card/10" />
      ) : data.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Aún no hay datos para mostrar.
        </div>
      ) : (
        <div className="h-72 min-h-72 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="month"
                tickFormatter={formatMonth}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={70}
                tickFormatter={(value: number) => `RD$${value.toLocaleString('es-DO')}`}
              />
              <Tooltip
                cursor={{ fill: 'var(--border)' }}
                contentStyle={{ backgroundColor: 'var(--popover)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--popover-foreground)' }}
                labelFormatter={(label: any) => typeof label === 'string' ? formatMonth(label) : ''}
                formatter={(value: any, name: any) => [
                  formatCurrency(Number(value || 0)),
                  name === 'income' ? 'Ingresos' : 'Gastos',
                ]}
              />
              <Legend
                formatter={(value: string) => (
                  <span className="text-sm text-muted-foreground">
                    {value === 'income' ? 'Ingresos' : 'Gastos'}
                  </span>
                )}
              />
              <Bar dataKey="income" fill="var(--color-income)" radius={[4, 4, 0, 0]} maxBarSize={40} />
              <Bar dataKey="expense" fill="var(--color-expense)" radius={[4, 4, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
