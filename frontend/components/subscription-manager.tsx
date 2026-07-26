import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Plus, Trash2, Power, AlertCircle, Loader2 } from 'lucide-react'
import { fetcher, formatCurrency, readErrorMessage, type Subscription } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { CategorySelect } from './category-select'

const inputClasses = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60"

export function SubscriptionManager() {
  const { mutate } = useSWRConfig()
  const { data: subscriptions, error, isLoading } = useSWR<Subscription[]>('/api/subscriptions', fetcher)

  const [isAdding, setIsAdding] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [type, setType] = useState<'income' | 'expense'>('expense')
  const [categoryId, setCategoryId] = useState('')
  const [frequency, setFrequency] = useState('monthly')
  const [nextDate, setNextDate] = useState('')

  const handleToggle = async (id: number, currentActive: number) => {
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/subscriptions/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: currentActive ? 0 : 1 })
      })
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'No se pudo cambiar el estado de la suscripción'))
      }
      await mutate('/api/subscriptions')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar la suscripción')
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('¿Seguro que deseas eliminar esta suscripción?')) return
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/subscriptions/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'No se pudo eliminar la suscripción'))
      }
      await mutate('/api/subscriptions')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al eliminar la suscripción')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg(null)

    try {
      const res = await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          amount: Number(amount),
          type,
          category_id: Number(categoryId),
          frequency,
          next_date: nextDate
        })
      })

      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'Error al guardar suscripción'))
      }

      await mutate('/api/subscriptions')
      setIsAdding(false)
      setName('')
      setAmount('')
      setCategoryId('')
      setNextDate('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar suscripción')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="border-b border-border p-5 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Suscripciones y Pagos Recurrentes</h2>
          <p className="text-sm text-muted-foreground">Automatiza tus gastos fijos (Netflix, Alquiler, etc.)</p>
        </div>
        <Button onClick={() => setIsAdding(!isAdding)} size="sm">
          {isAdding ? 'Cancelar' : <><Plus className="size-4 mr-1" /> Nueva</>}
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
              <label className="text-sm font-medium">Nombre</label>
              <input required value={name} onChange={e => setName(e.target.value)} className={inputClasses} placeholder="Ej. Netflix" />
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Monto</label>
              <input required type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className={inputClasses} placeholder="Ej. 15.99" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Tipo</label>
              <select value={type} onChange={e => {setType(e.target.value as any); setCategoryId('')}} className={inputClasses}>
                <option value="expense">Gasto</option>
                <option value="income">Ingreso</option>
              </select>
            </div>

            <CategorySelect
              value={categoryId}
              onChange={setCategoryId}
              type={type}
              required
            />

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Frecuencia</label>
              <select value={frequency} onChange={e => setFrequency(e.target.value)} className={inputClasses}>
                <option value="weekly">Semanal</option>
                <option value="biweekly">Quincenal</option>
                <option value="monthly">Mensual</option>
                <option value="yearly">Anual</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Próximo Cobro</label>
              <input required type="date" value={nextDate} onChange={e => setNextDate(e.target.value)} className={inputClasses} />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex justify-end mt-2">
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                Guardar Suscripción
              </Button>
            </div>
          </form>
        </div>
      )}

      {error ? (
        <div className="p-8 text-center text-sm text-destructive">
          Error al cargar suscripciones: {error instanceof Error ? error.message : 'error desconocido'}
        </div>
      ) : isLoading || !subscriptions ? (
        <div className="p-5 flex flex-col gap-3">
          {[1,2].map(i => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          No tienes pagos recurrentes configurados.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Suscripción</th>
                <th className="px-5 py-3 font-medium">Frecuencia</th>
                <th className="px-5 py-3 font-medium">Próximo Cobro</th>
                <th className="px-5 py-3 font-medium text-right">Monto</th>
                <th className="px-5 py-3 font-medium text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map(sub => (
                <tr key={sub.id} className={`border-b border-border/50 last:border-0 ${sub.active ? '' : 'opacity-50 grayscale'}`}>
                  <td className="px-5 py-3.5 font-medium">
                    <div className="flex flex-col">
                      <span>{sub.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">{sub.category_name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 capitalize text-muted-foreground">
                    {sub.frequency === 'weekly' ? 'Semanal' : sub.frequency === 'biweekly' ? 'Quincenal' : sub.frequency === 'monthly' ? 'Mensual' : 'Anual'}
                  </td>
                  <td className="px-5 py-3.5 text-muted-foreground">
                    {sub.next_date}
                  </td>
                  <td className={`px-5 py-3.5 text-right font-semibold tabular-nums ${sub.type === 'income' ? 'text-income' : 'text-expense'}`}>
                    {sub.type === 'income' ? '+' : '−'}
                    {formatCurrency(sub.amount_decimal)}
                  </td>
                  <td className="px-5 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <Button
                        variant={sub.active ? 'secondary' : 'outline'}
                        size="icon-xs"
                        onClick={() => handleToggle(sub.id, sub.active)}
                        title={sub.active ? 'Pausar' : 'Activar'}
                      >
                        <Power className={`size-3 ${sub.active ? 'text-primary' : 'text-muted-foreground'}`} />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon-xs"
                        onClick={() => handleDelete(sub.id)}
                        title="Eliminar"
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
