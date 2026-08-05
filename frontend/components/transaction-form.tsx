import { useState, useCallback } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Plus, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { CategorySelect } from './category-select'
import { authHeaders } from '@/lib/auth'

import { fetcher } from '@/lib/api'
const inputClasses =
  'w-full rounded-lg border border-border bg-card/20 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 font-sans transition-all'
const monoInputClasses =
  'w-full rounded-lg border border-border bg-card/20 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 font-mono transition-all'

interface BankCard {
  id: number
  bank_name: string
  last_4_digits: string
  card_type: 'debit' | 'credit' | 'savings'
  balance?: number
}

export function TransactionForm() {
  const { mutate } = useSWRConfig()

  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [amount, setAmount] = useState('')
  const [type, setType] = useState<'income' | 'expense'>('expense')
  const [categoryId, setCategoryId] = useState('')
  const [cardId, setCardId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [status, setStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  const { data: bankCards } = useSWR<BankCard[]>('/api/bank-cards', fetcher)

  const handleSubmit = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('saving')
    setErrorMessage('')

    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          description: description.trim(),
          amount: Number.parseFloat(amount),
          type,
          category_id: Number(categoryId),
          tags: tags.trim() || null,
          date,
          card_id: cardId ? Number(cardId) : null,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? 'No se pudo guardar la transacción.')
      }

      // Refresh all dashboard data
      await Promise.all([
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
        mutate('/api/summary/categories'),
        mutate('/api/bank-cards'),
      ])

      setDescription('')
      setTags('')
      setAmount('')
      setCategoryId('')
      setCardId('')
      setStatus('success')
      setTimeout(() => setStatus('idle'), 2500)
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'Error de conexión.')
    }
  }, [description, amount, type, categoryId, tags, date, cardId, mutate])

  return (
      <section className="rounded-xl border border-border bg-card/20 p-5 shadow-sm backdrop-blur-xs">
        <header className="mb-4 pb-2 border-b border-border">
          <span className="text-[10px] font-mono tracking-widest uppercase text-accent/80">ASIENTO CONTABLE</span>
          <h2 className="text-base font-serif-title tracking-wide text-foreground">Registrar Transacción</h2>
        </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="description" className="text-xs font-mono uppercase text-muted-foreground">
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
          <label htmlFor="tags" className="text-xs font-mono uppercase text-muted-foreground">
            Etiquetas <span className="text-muted-foreground/60 font-normal">(opcional)</span>
          </label>
          <input
            id="tags"
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Ej. viaje_2026, cena, ocio"
            className={monoInputClasses}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="amount" className="text-xs font-mono uppercase text-muted-foreground">
            Monto (RD$)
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
            className={monoInputClasses}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="type" className="text-xs font-mono uppercase text-muted-foreground">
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
            <option value="expense">Gasto (-)</option>
            <option value="income">Ingreso (+)</option>
          </select>
        </div>

        <CategorySelect
          value={categoryId}
          onChange={setCategoryId}
          type={type}
          required
        />

        {bankCards && bankCards.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="card" className="text-xs font-mono uppercase text-muted-foreground">
              Cuenta / Tarjeta <span className="text-muted-foreground/60 font-normal">(opcional)</span>
            </label>
            <select
              id="card"
              value={cardId}
              onChange={(e) => setCardId(e.target.value)}
              className={inputClasses}
            >
              <option value="">Ninguna</option>
              {bankCards.map(card => (
                <option key={card.id} value={card.id}>
                  {card.bank_name} (•• {card.last_4_digits})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="date" className="text-xs font-mono uppercase text-muted-foreground">
            Fecha
          </label>
          <input
            id="date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={monoInputClasses}
          />
        </div>

        {status === 'error' && (
          <p className="flex items-center gap-2 text-xs font-mono text-destructive" role="alert">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </p>
        )}
        {status === 'success' && (
          <p className="flex items-center gap-2 text-xs font-mono text-emerald-400" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            Transacción registrada en el libro contable.
          </p>
        )}

        <button
          type="submit"
          disabled={status === 'saving'}
          className="flex items-center justify-center gap-2 rounded-lg border border-border-accent bg-card/40 px-4 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider text-accent transition-all hover:bg-card/50 hover:border-border-accent/60 disabled:opacity-60 cursor-pointer shadow-xs"
        >
          {status === 'saving' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
          {status === 'saving' ? 'REGISTRANDO…' : 'REGISTRAR TRANSACCIÓN'}
        </button>
      </form>
    </section>
  )
}
