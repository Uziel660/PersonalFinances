'use client'

import { useState, useMemo } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { AlertCircle, Plus, Loader2, Save, Trash2, Edit2 } from 'lucide-react'
import { fetcher, formatCurrency, readErrorMessage, type Category } from '@/lib/api'
import { Button } from '@/components/ui/button'

const inputClasses = "w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60"

export function BudgetManager() {
  const { mutate } = useSWRConfig()
  const { data: categories, isLoading: isLoadingCat, error: categoriesError } = useSWR<Category[]>('/api/categories', fetcher)
  const { data: categorySummary, isLoading: isLoadingSum, error: summaryError } = useSWR<any[]>('/api/summary/categories', fetcher)

  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const isLoading = isLoadingCat || isLoadingSum
  // Sin esto un fallo de carga se veía como una lista de presupuestos vacía.
  const loadError = categoriesError || summaryError

  // Combine categories with their current spending
  const budgets = useMemo(() => {
    if (!categories) return []
    const expenseCategories = categories.filter(c => c.type === 'expense')
    
    return expenseCategories.map(cat => {
      const summary = categorySummary?.find(s => s.id === cat.id)
      return {
        ...cat,
        spent: summary?.amount || 0
      }
    }).sort((a, b) => {
      // Show those with budgets first
      if (a.budget_limit && !b.budget_limit) return -1
      if (!a.budget_limit && b.budget_limit) return 1
      return b.spent - a.spent
    })
  }, [categories, categorySummary])

  const handleSaveBudget = async (categoryId: number, limit: number | null) => {
    setIsSaving(true)
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/categories/${categoryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budget_limit: limit })
      })
      if (!res.ok) throw new Error(await readErrorMessage(res, 'Error al guardar presupuesto'))
      await mutate('/api/categories')
      setEditingCategoryId(null)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar presupuesto')
    } finally {
      setIsSaving(false)
    }
  }

  const startEditing = (cat: any) => {
    setEditingCategoryId(cat.id)
    setEditAmount(cat.budget_limit ? String(cat.budget_limit) : '')
  }

  if (isLoading) {
    return (
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="h-6 w-1/3 animate-pulse rounded bg-muted mb-4" />
        <div className="flex flex-col gap-4">
          {[1,2,3].map(i => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted/50" />)}
        </div>
      </section>
    )
  }

  if (loadError) {
    return (
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold text-foreground">Presupuestos Mensuales</h2>
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>
            No se pudieron cargar los presupuestos:{' '}
            {loadError instanceof Error ? loadError.message : 'error desconocido'}
          </span>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="border-b border-border p-5">
        <h2 className="text-base font-semibold text-foreground">Presupuestos Mensuales</h2>
        <p className="text-sm text-muted-foreground">Establece límites de gasto por categoría</p>
      </header>

      {errorMsg && (
        <div className="flex items-center gap-2 bg-destructive/10 px-5 py-3 text-sm text-destructive border-b border-border/50">
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="p-5 flex flex-col gap-6">
        {budgets.map(cat => {
          const hasBudget = cat.budget_limit !== null && cat.budget_limit !== undefined
          const isEditing = editingCategoryId === cat.id
          
          let percentage = 0
          if (hasBudget && cat.budget_limit! > 0) {
            percentage = Math.min(100, (cat.spent / cat.budget_limit!) * 100)
          }

          let barColor = 'bg-primary'
          if (percentage >= 100) barColor = 'bg-destructive'
          else if (percentage >= 80) barColor = 'bg-yellow-500'

          return (
            <div key={cat.id} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">{cat.name}</span>
                  {hasBudget && !isEditing && (
                    <span className="text-xs text-muted-foreground">
                      {formatCurrency(cat.spent)} / {formatCurrency(cat.budget_limit!)}
                    </span>
                  )}
                  {!hasBudget && !isEditing && (
                    <span className="text-xs text-muted-foreground">
                      Sin límite (Gastado: {formatCurrency(cat.spent)})
                    </span>
                  )}
                </div>
                
                <div className="flex items-center gap-2">
                  {isEditing ? (
                    <>
                      <input 
                        type="number"
                        className={`${inputClasses} w-24`}
                        placeholder="Monto"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        autoFocus
                      />
                      <Button 
                        size="icon-xs" 
                        disabled={isSaving}
                        onClick={() => handleSaveBudget(cat.id, editAmount ? Number(editAmount) : null)}
                      >
                        {isSaving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
                      </Button>
                      <Button 
                        size="icon-xs" 
                        variant="outline"
                        onClick={() => setEditingCategoryId(null)}
                      >
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    <Button size="icon-xs" variant="ghost" onClick={() => startEditing(cat)}>
                      <Edit2 className="size-3 text-muted-foreground hover:text-foreground" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Progress bar only for categories with a budget */}
              {hasBudget && !isEditing && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div 
                    className={`h-full ${barColor} transition-all duration-500`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
