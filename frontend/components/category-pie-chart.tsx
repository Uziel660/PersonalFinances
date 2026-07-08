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

// Colores armoniosos para el gráfico de pastel que encajen en modo oscuro
const COLORS = [
  'oklch(0.65 0.22 25)', // Rojo/Naranja principal
  'oklch(0.72 0.19 150)', // Verde
  'oklch(0.70 0.15 250)', // Azul
  'oklch(0.75 0.18 50)',  // Amarillo oscuro
  'oklch(0.60 0.15 300)', // Violeta
  'oklch(0.65 0.18 200)', // Cian
  'oklch(0.65 0.20 350)', // Rosa
  'oklch(0.55 0.10 100)', // Verde oliva
]

export function CategoryPieChart() {
  const { data, error, isLoading } = useSWR<CategorySummary[]>('/api/summary/categories', fetcher)

  // Filter out any categories with 0 or negative amount just in case, though API returns only >0 usually
  const chartData = data?.filter(item => item.amount > 0) || []

  return (
    <section className="flex h-full flex-col rounded-xl border border-border bg-card p-5">
      <header className="mb-4">
        <h2 className="text-base font-semibold text-foreground">Distribución de Gastos</h2>
        <p className="text-sm text-muted-foreground">Mes actual por categoría</p>
      </header>

      {error ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          No se pudo cargar el gráfico.
        </div>
      ) : isLoading || !data ? (
        <div className="h-72 flex-1 animate-pulse rounded-lg bg-muted" />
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
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  border: '1px solid var(--border)',
                  borderRadius: '0.5rem',
                  color: 'var(--popover-foreground)',
                }}
                itemStyle={{ color: 'var(--foreground)' }}
                formatter={(value: number) => [formatCurrency(value), 'Gasto']}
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
