import { useState, useCallback } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Plus, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { readErrorMessage } from '@/lib/api'
import { CategorySelect } from './category-select'

const inputClasses =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60'

export function TransactionForm() {
  const { mutate } = useSWRConfig()

  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [amount, setAmount] = useState('')
  const [type, setType] = useState<'income' | 'expense'>('expense')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [status, setStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  const handleSubmit = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('saving')
    setErrorMessage('')

    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: description.trim(),
          amount_decimal: Number.parseFloat(amount),
          type,
          category_id: Number(categoryId),
          tags: tags.trim() || null,
          date,
        }),
      })

      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'No se pudo guardar la transacción.'))
      }

      // Refresh all dashboard data
      await Promise.all([
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
        mutate('/api/summary/categories'),
      ])

      setDescription('')
      setTags('')
      setAmount('')
      setCategoryId('')
      setStatus('success')
      setTimeout(() => setStatus('idle'), 2500)
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'Error de conexión.')
    }
  }, [description, amount, type, categoryId, tags, date, mutate])

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <header className="mb-4">
        <h2 className="text-base font-semibold text-foreground">Registrar transacción</h2>
        <p className="text-sm text-muted-foreground">Añade un ingreso o gasto</p>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="description" className="text-sm font-medium text-foreground">
            Descripción
          </label>
          <input
            id="description"
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej. Cena con amigos"
            className={inputClasses}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="tags" className="text-sm font-medium text-foreground">
            Etiquetas <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id="tags"
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Ej. viaje_2026, cena, ocio"
            className={inputClasses}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="amount" className="text-sm font-medium text-foreground">
            Monto
          </label>
          <input
            id="amount"
            type="number"
            required
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className={inputClasses}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="type" className="text-sm font-medium text-foreground">
            Tipo
          </label>
          <select
            id="type"
            value={type}
            onChange={(e) => {
              setType(e.target.value as 'income' | 'expense')
              setCategoryId('')
            }}
            className={inputClasses}
          >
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
          <label htmlFor="date" className="text-sm font-medium text-foreground">
            Fecha
          </label>
          <input
            id="date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClasses}
          />
        </div>

        {status === 'error' && (
          <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </p>
        )}
        {status === 'success' && (
          <p className="flex items-center gap-2 text-sm text-income" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            Transacción guardada correctamente.
          </p>
        )}

        <button
          type="submit"
          disabled={status === 'saving'}
          className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {status === 'saving' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
          {status === 'saving' ? 'Guardando…' : 'Agregar transacción'}
        </button>
      </form>
    </section>
  )
}
