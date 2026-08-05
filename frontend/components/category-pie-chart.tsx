'use client'

import useSWR from 'swr'
import { AlertCircle } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { fetcher, formatCurrency } from '@/lib/api'

interface CategorySummary {
  name: string
  icon: string
  amount: number
}

// Warm artisan colors for the ledger theme
const COLORS = [
  'oklch(0.68 0.18 45)',  // Ámbar cálido / Cobre
  'oklch(0.72 0.16 150)', // Esmeralda
  'oklch(0.65 0.19 264)', // Índigo / Violeta
  'oklch(0.75 0.16 80)',  // Oro / Mostaza
  'oklch(0.68 0.20 20)',  // Carmesí / Terracota
  'oklch(0.70 0.14 195)', // Azul cianita
  'oklch(0.62 0.16 310)', // Púrpura
  'oklch(0.65 0.12 110)', // Salvia / Olivo
]

export function CategoryPieChart() {
  const { data, error, isLoading } = useSWR<CategorySummary[]>('/api/summary/categories', fetcher)

  // Filter out any categories with 0 or negative amount just in case, though API returns only >0 usually
  const chartData = data?.filter(item => item.amount > 0) || []

  return (
    <section className="flex h-full flex-col rounded-xl border border-border bg-card/20 p-5 shadow-sm backdrop-blur-xs">
      <header className="mb-4 pb-2 border-b border-border">
        <span className="text-[10px] font-mono tracking-widest uppercase text-accent/80">ANÁLISIS POR CATEGORÍA</span>
        <h2 className="text-base font-serif-title tracking-wide text-foreground">Distribución de Gastos</h2>
      </header>
      
      {error ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          No se pudo cargar el gráfico.
        </div>
      ) : isLoading || !data ? (
        <div className="h-72 flex-1 animate-pulse rounded-lg bg-card/10" />
      ) : chartData.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Aún no hay gastos registrados este mes.
        </div>
      ) : (
        <div className="h-72 min-h-72 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius="45%"
                outerRadius="65%"
                paddingAngle={4}
                dataKey="amount"
                nameKey="name"
                stroke="none"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ backgroundColor: 'var(--popover)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--popover-foreground)' }}
                itemStyle={{ color: 'var(--foreground)' }}
                formatter={(value: any) => [formatCurrency(Number(value) || 0), 'Gasto']}
              />
              <Legend 
                layout="horizontal" 
                verticalAlign="bottom" 
                align="center"
                wrapperStyle={{ fontSize: '12px', paddingTop: '20px' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
