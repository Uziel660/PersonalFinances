'use client'

import { useState, useMemo } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Plus, Trash2, AlertCircle, Loader2, Target, DollarSign, X, Pin } from 'lucide-react'
import { fetcher, formatCurrency, type Goal } from '@/lib/api'
import { authHeaders } from '@/lib/auth'
import { Button } from '@/components/ui/button'

const inputClasses = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60"

export function SavingsGoals() {
  const { mutate } = useSWRConfig()
  const { data: goals, error, isLoading } = useSWR<Goal[]>('/api/goals', fetcher)

  const [isAdding, setIsAdding] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [deadline, setDeadline] = useState('')

  const [contributeGoalId, setContributeGoalId] = useState<number | null>(null)
  const [contributeAmount, setContributeAmount] = useState('')
  
  const [showAll, setShowAll] = useState(false)

  const handleDelete = async (id: number) => {
    if (!confirm('¿Seguro que deseas eliminar esta meta? Todo el dinero acumulado en ella se reembolsará automáticamente a tu saldo.')) return
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/goals/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders() },
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Error al eliminar meta')
      }
      
      // La meta se eliminó y el dinero se reembolsó, recargamos todo
      await Promise.all([
        mutate('/api/goals'),
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
        mutate('/api/summary/categories'),
      ])
    } catch (err: any) {
      setErrorMsg(err.message)
    }
  }

  const handleTogglePin = async (goal: Goal) => {
    setErrorMsg(null)
    try {
      const isPinning = goal.is_pinned !== 1
      
      if (isPinning) {
        // Enforce max 2 pinned goals
        const currentlyPinned = goals?.filter(g => g.is_pinned === 1) || []
        if (currentlyPinned.length >= 2) {
          // Unpin the first one
          const oldestPinned = currentlyPinned[0]
          await fetch(`/api/goals/${oldestPinned.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            body: JSON.stringify({ is_pinned: 0 }),
          })
        }
      }

      const res = await fetch(`/api/goals/${goal.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ is_pinned: isPinning ? 1 : 0 }),
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Error al actualizar meta')
      }
      mutate('/api/goals')
    } catch (err: any) {
      setErrorMsg(err.message)
    }
  }

  const dashboardGoals = useMemo(() => {
    if (!goals) return []
    
    // 1. Separar las fijadas (is_pinned === 1) - estas siempre se muestran (completadas o no)
    const pinned = goals.filter(g => g.is_pinned === 1)

    // 2. Separar las no fijadas que NO estén completadas
    const unpinnedIncomplete = goals.filter(g => {
      if (g.is_pinned === 1) return false
      const pct = (g.current_amount_decimal / g.target_amount_decimal) * 100
      return pct < 100
    })

    // 3. Tomar las fijadas primero, rellenando con no fijadas incompletas hasta completar 2
    const result = [...pinned]
    if (result.length < 2) {
      const needed = 2 - result.length
      result.push(...unpinnedIncomplete.slice(0, needed))
    }

    return result.slice(0, 2)
  }, [goals])

  const totalActiveGoalsCount = useMemo(() => {
    if (!goals) return 0
    // Metas no completadas
    return goals.filter(g => (g.current_amount_decimal / g.target_amount_decimal) * 100 < 100).length
  }, [goals])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg(null)

    try {
      const res = await fetch('/api/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          name,
          target_amount: Number(targetAmount),
          deadline: deadline || null
        })
      })

      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Error al crear meta')
      }

      await mutate('/api/goals')
      setIsAdding(false)
      setName('')
      setTargetAmount('')
      setDeadline('')
    } catch (err: any) {
      setErrorMsg(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleContribute = async (e: React.FormEvent, goalId: number) => {
    e.preventDefault()
    if (!contributeAmount || Number(contributeAmount) <= 0) return
    setSubmitting(true)
    setErrorMsg(null)

    try {
      const res = await fetch(`/api/goals/${goalId}/contribute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ amount: Number(contributeAmount) })
      })

      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Error al aportar a la meta')
      }

      await Promise.all([
        mutate('/api/goals'),
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
        mutate('/api/summary/categories'),
      ])
      
      setContributeGoalId(null)
      setContributeAmount('')
    } catch (err: any) {
      setErrorMsg(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const renderGoalCard = (goal: Goal) => {
    const percentage = Math.min(100, (goal.current_amount_decimal / goal.target_amount_decimal) * 100)
    const isCompleted = percentage >= 100

    return (
      <div key={goal.id} className="group relative rounded-xl bg-muted/30 p-4 hover:bg-muted/50 transition-colors border border-transparent hover:border-border/50">
        <div className={`absolute right-2 top-2 flex items-center gap-1 ${goal.is_pinned === 1 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}>
          <Button 
            variant="ghost" 
            size="icon-xs" 
            className={`${goal.is_pinned === 1 ? 'text-primary' : 'text-muted-foreground'} hover:text-primary`}
            onClick={() => handleTogglePin(goal)}
            title={goal.is_pinned === 1 ? "Desanclar del panel" : "Anclar al panel"}
          >
            <Pin className={`size-3 ${goal.is_pinned === 1 ? 'fill-primary' : ''}`} />
          </Button>
          <Button 
            variant="ghost" 
            size="icon-xs" 
            className="text-muted-foreground hover:text-destructive"
            onClick={() => handleDelete(goal.id)}
            title="Eliminar Meta"
          >
            <Trash2 className="size-3" />
          </Button>
        </div>

        <div className="mb-3 pr-6">
          <h3 className="font-medium text-foreground">{goal.name}</h3>
          {goal.deadline && <p className="text-xs text-muted-foreground mt-0.5">Límite: {goal.deadline}</p>}
        </div>

        <div className="mb-2 flex flex-wrap items-end justify-between gap-2 text-sm">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground mb-0.5">Ahorrado</span>
            <span className="font-semibold text-foreground">{formatCurrency(goal.current_amount_decimal)}</span>
          </div>
          <div className="flex flex-col text-right">
            <span className="text-xs text-muted-foreground mb-0.5">Objetivo</span>
            <span className="text-muted-foreground font-medium">{formatCurrency(goal.target_amount_decimal)}</span>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-muted-foreground/20 mb-4 relative">
          <div 
            className={`absolute inset-y-0 left-0 ${isCompleted ? 'bg-income' : 'bg-primary'} transition-[width] duration-1000 ease-out`}
            style={{ width: `${percentage}%` }}
          />
        </div>

        {isCompleted ? (
          <div className="text-center text-xs font-medium text-income bg-income/10 py-1.5 rounded-md">
            ¡Meta Completada! 🎉
          </div>
        ) : contributeGoalId === goal.id ? (
          <form onSubmit={(e) => handleContribute(e, goal.id)} className="flex flex-col gap-2 mt-2">
            <div className="flex items-center gap-2">
              <input 
                type="number" 
                step="0.01"
                required
                autoFocus
                className={`${inputClasses} h-8 py-1 px-2 text-xs`}
                placeholder="Monto a aportar..."
                value={contributeAmount}
                onChange={e => setContributeAmount(e.target.value)}
              />
               <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs shrink-0 bg-accent/10 border border-accent text-accent hover:bg-accent/20">
                 Aportar
               </Button>
            </div>
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs w-full text-muted-foreground" onClick={() => setContributeGoalId(null)}>
              Cancelar
            </Button>
          </form>
        ) : (
          <Button variant="outline" size="sm" className="w-full text-xs h-8 bg-background" onClick={() => setContributeGoalId(goal.id)}>
            <DollarSign className="size-3 mr-1" /> Hacer un aporte
          </Button>
        )}
      </div>
    )
  }

  return (
    <section className="rounded-xl border border-border bg-card/20 shadow-sm backdrop-blur-xs">
      <header className="border-b border-border p-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg border border-border-accent bg-card/30 text-accent">
            <Target className="size-4" />
          </span>
          <div>
            <span className="text-[10px] font-mono tracking-widest uppercase text-accent/80">PROYECTOS & METAS</span>
            <h2 className="text-base font-serif-title tracking-wide text-foreground">Metas de Ahorro</h2>
          </div>
        </div>
        <Button onClick={() => setIsAdding(!isAdding)} variant="ledger" size="xs">
          {isAdding ? 'Cancelar' : <><Plus className="size-3.5 mr-1" /> Nueva Meta</>}
        </Button>
      </header>

      {errorMsg && (
        <div className="flex items-center gap-2 bg-destructive/10 px-5 py-3 text-sm text-destructive border-b border-border/50">
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isAdding && (
        <div className="p-5 border-b border-border/50 bg-muted/20">
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">¿Para qué ahorras?</label>
              <input required value={name} onChange={e => setName(e.target.value)} className={inputClasses} placeholder="Ej. Viaje a Japón" />
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Monto Objetivo</label>
              <input required type="number" step="0.01" value={targetAmount} onChange={e => setTargetAmount(e.target.value)} className={inputClasses} placeholder="Ej. 5000" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Fecha Límite (Opcional)</label>
              <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} className={inputClasses} />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex justify-end mt-2">
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                Guardar Meta
              </Button>
            </div>
          </form>
        </div>
      )}

      {error ? (
        <div className="p-8 text-center text-sm text-destructive">Error al cargar metas.</div>
      ) : isLoading || !goals ? (
        <div className="p-5 flex flex-col gap-3">
          {[1,2].map(i => <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : goals.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          No tienes metas de ahorro actualmente.
        </div>
      ) : (
        <div className="p-5 flex flex-col gap-5">
          {dashboardGoals.map(renderGoalCard)}
          
          {/* El botón de ver todas se muestra si hay metas completadas (ocultas) o si hay más de 2 metas activas en total */}
          {((goals?.length || 0) > dashboardGoals.length) && (
            <Button variant="outline" className="w-full mt-2" onClick={() => setShowAll(true)}>
              Ver todas las metas ({goals.length})
            </Button>
          )}
        </div>
      )}

      {/* Modal para ver todas las metas */}
      {showAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-card w-full max-w-4xl max-h-[85vh] rounded-xl border border-border shadow-xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <header className="px-5 py-4 border-b border-border flex justify-between items-center bg-muted/10">
              <div className="flex items-center gap-2">
                <Target className="size-5 text-primary" />
                <h2 className="font-semibold text-lg">Todas las Metas ({goals?.length || 0})</h2>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setShowAll(false)} className="rounded-full">
                <X className="size-5" />
              </Button>
            </header>
            <div className="flex-1 overflow-y-auto p-5">
              <div className="grid gap-5 grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                {goals?.map(renderGoalCard)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
