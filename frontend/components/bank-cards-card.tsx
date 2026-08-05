'use client'

import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { CreditCard, Plus, Trash2, Loader2, AlertCircle, ChevronUp, Landmark, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/toast'
import { fetcher } from '@/lib/api'
import { authHeaders } from '@/lib/auth'
import { DOMINICAN_FINANCIAL_INSTITUTIONS, isKnownDominicanInstitution, OTHER_BANK } from '@/lib/dominican-banks'

// ─── Types ──────────────────────────────────────────────────────────────────────

interface BankCard {
  id: number
  bank_name: string
  last_4_digits: string
  card_type: 'debit' | 'credit' | 'savings'
  initial_balance?: number
  product_name?: string | null
  currency?: string
  credit_limit?: number | null
  brand?: string | null
  balance?: number
  created_at: string
}

// ─── Styles ─────────────────────────────────────────────────────────────────────

const inputClasses =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60'

const CARD_TYPE_LABELS: Record<string, string> = {
  debit: 'Débito',
  credit: 'Crédito',
  savings: 'Cuenta de Ahorro'
}

const CARD_TYPE_COLORS: Record<string, string> = {
  debit: 'bg-debit/15 text-debit',
  credit: 'bg-credit/15 text-credit',
  savings: 'bg-savings/15 text-savings'
}

// ─── Component ──────────────────────────────────────────────────────────────────

interface BankCardsCardProps {
  initiallyAdding?: boolean
  onAddingChange?: (isAdding: boolean) => void
}

export function BankCardsCard({ initiallyAdding = false, onAddingChange }: BankCardsCardProps) {
  const { mutate } = useSWRConfig()
  const { toast } = useToast()
  const { data: cards, error, isLoading } = useSWR<BankCard[]>('/api/bank-cards', fetcher)

  const [isAdding, setIsAdding] = useState(initiallyAdding)
  const [submitting, setSubmitting] = useState(false)

  // Form state
  const [editingCardId, setEditingCardId] = useState<number | null>(null)
  const [bankName, setBankName] = useState('')
  const [isCustomBank, setIsCustomBank] = useState(false)
  const [last4, setLast4] = useState('')
  const [cardType, setCardType] = useState<'debit' | 'credit' | 'savings'>('debit')
  const [initialBalance, setInitialBalance] = useState('')
  const [productName, setProductName] = useState('')
  const [currency, setCurrency] = useState('RD$')
  const [creditLimit, setCreditLimit] = useState('')
  const [brand, setBrand] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  // ── Handlers ────────────────────────────────────────────────────────────────

  const resetForm = () => {
    setBankName('')
    setIsCustomBank(false)
    setLast4('')
    setInitialBalance('')
    setProductName('')
    setCurrency('RD$')
    setCreditLimit('')
    setBrand('')
    setCardType('debit')
    setEditingCardId(null)
    setFormError(null)
  }

  const closeForm = () => {
    setIsAdding(false)
    onAddingChange?.(false)
    resetForm()
  }

  const handleStartEdit = (card: BankCard) => {
    setEditingCardId(card.id)
    setBankName(card.bank_name)
    setIsCustomBank(!isKnownDominicanInstitution(card.bank_name))
    setLast4(card.last_4_digits)
    setCardType(card.card_type)
    setInitialBalance(card.initial_balance !== undefined ? (card.initial_balance / 100).toString() : '0')
    setProductName(card.product_name || '')
    setCurrency(card.currency || 'RD$')
    setCreditLimit(card.credit_limit !== null && card.credit_limit !== undefined ? (card.credit_limit / 100).toString() : '')
    setBrand(card.brand === 'N/A' ? '' : card.brand || '')
    setFormError(null)
    setIsAdding(true)
  }

  const handleSave = async () => {
    setFormError(null)

    if (!bankName.trim()) {
      setFormError('El nombre del banco es obligatorio.')
      return
    }
    if (!/^\d{4}$/.test(last4)) {
      setFormError('Los últimos 4 dígitos deben ser exactamente 4 números.')
      return
    }

    setSubmitting(true)
    try {
      const isEdit = editingCardId !== null
      const url = isEdit ? `/api/bank-cards/${editingCardId}` : '/api/bank-cards'
      const method = isEdit ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          bank_name: bankName.trim(),
          last_4_digits: last4,
          card_type: cardType,
          initial_balance: initialBalance ? parseFloat(initialBalance) : 0,
          product_name: productName.trim() || null,
          currency: currency.trim() || 'RD$',
          credit_limit: creditLimit ? parseFloat(creditLimit) : null,
          brand: brand.trim() || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      toast(isEdit ? 'Tarjeta actualizada correctamente.' : 'Tarjeta registrada correctamente.', 'success')
      closeForm()
      mutate('/api/bank-cards')
    } catch (err: any) {
      const msg = err.message || 'Error inesperado'
      setFormError(msg)
      toast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: number, label: string) => {
    if (!confirm(`¿Eliminar la tarjeta terminada en ${label}?`)) return

    try {
      const res = await fetch(`/api/bank-cards/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders() },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')

      toast('Tarjeta eliminada.', 'success')
      mutate('/api/bank-cards')
    } catch (err: any) {
      toast(err.message || 'Error al eliminar la tarjeta.', 'error')
    }
  }

  // Handle only-4-digits input
  const handleLast4Change = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 4)
    setLast4(digits)
  }

  const handleBankChange = (value: string) => {
    if (value === OTHER_BANK) {
      setBankName('')
      setIsCustomBank(true)
      return
    }
    setBankName(value)
    setIsCustomBank(false)
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
      <section className="rounded-xl border border-border bg-card/60 backdrop-blur-xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <CreditCard className="size-4.5" />
          </span>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-serif-title tracking-wide text-foreground">Tarjetas Bancarias</h3>
            <p className="text-xs text-muted-foreground">
              Registra tus tarjetas para vincularlas a las transacciones.
            </p>
          </div>
      </div>

      <div className="px-5 py-4 space-y-4">
        {/* Loading */}
        {isLoading && (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>Error al cargar tarjetas.</span>
          </div>
        )}

        {/* Existing cards */}
        {!isLoading && !error && cards && cards.length > 0 && (
          <div className="space-y-2">
            {cards.map((card) => (
              <div
                key={card.id}
                className="flex items-center gap-3 rounded-lg border border-white/10 bg-background/50 px-4 py-3"
              >
                {/* Card icon */}
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  <Landmark className="size-4 text-muted-foreground" />
                </span>

                {/* Info */}
                <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{card.bank_name}</p>
                    <p className="text-xs text-muted-foreground font-mono tracking-widest">
                      •••• •••• •••• {card.last_4_digits}
                    </p>
                  </div>
                  {typeof card.balance === 'number' && (
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-xs text-muted-foreground mb-0.5">Saldo</p>
                      <p className={`text-sm font-semibold tracking-tight ${card.balance < 0 ? 'text-destructive' : 'text-foreground'}`}>
                        {(card.balance / 100).toLocaleString('es-DO', { style: 'currency', currency: 'DOP' })}
                      </p>
                    </div>
                  )}
                </div>

                {/* Card type badge */}
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${CARD_TYPE_COLORS[card.card_type]}`}
                >
                  {CARD_TYPE_LABELS[card.card_type]}
                </span>

                {/* Edit */}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => handleStartEdit(card)}
                  title="Editar tarjeta"
                >
                  <Pencil className="size-3 text-muted-foreground hover:text-foreground" />
                </Button>

                {/* Delete */}
                <Button
                  variant="destructive"
                  size="icon-xs"
                  onClick={() => handleDelete(card.id, card.last_4_digits)}
                  title="Eliminar tarjeta"
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !error && cards && cards.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CreditCard className="size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              No hay tarjetas registradas.
            </p>
          </div>
        )}

        {/* Add / Edit form */}
        {isAdding ? (
          <div className="space-y-3 rounded-lg border border-white/10 bg-background/50 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">
                {editingCardId ? 'Editar tarjeta / cuenta' : 'Nueva tarjeta / cuenta'}
              </p>
              <button
                onClick={closeForm}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <ChevronUp className="size-4" />
              </button>
            </div>

            {/* Bank name */}
            <div>
              <label htmlFor="bank-name" className="block text-xs font-medium text-muted-foreground mb-1">
                Nombre del banco
              </label>
              <select
                id="bank-name"
                value={isCustomBank ? OTHER_BANK : bankName}
                onChange={(e) => handleBankChange(e.target.value)}
                className={inputClasses}
              >
                <option value="">Selecciona una entidad</option>
                {DOMINICAN_FINANCIAL_INSTITUTIONS.map((institution) => (
                  <option key={institution} value={institution}>{institution}</option>
                ))}
                <option value={OTHER_BANK}>{OTHER_BANK}</option>
              </select>
              {isCustomBank && (
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Escribe el nombre de la entidad"
                  className={`${inputClasses} mt-2`}
                  aria-label="Nombre de otro banco"
                />
              )}
            </div>

            {/* Last 4 digits */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Últimos 4 dígitos
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={last4}
                onChange={(e) => handleLast4Change(e.target.value)}
                placeholder="1234"
                maxLength={4}
                className={`${inputClasses} font-mono tracking-[0.3em] text-center`}
              />
            </div>

            {/* Initial Balance */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Saldo Inicial (Opcional)
              </label>
              <input
                type="number"
                step="0.01"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="0.00"
                className={inputClasses}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Nombre del producto (Opcional)
              </label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Ej: Visa Platinum"
                className={inputClasses}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Moneda
                </label>
                <input
                  type="text"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  placeholder="RD$"
                  className={inputClasses}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Marca (Opcional)
                </label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Visa"
                  className={inputClasses}
                />
              </div>
            </div>

            {/* Card type */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Tipo de tarjeta / cuenta
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['debit', 'credit', 'savings'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCardType(t)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                      cardType === t
                        ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30'
                        : 'border-input bg-background text-muted-foreground hover:border-muted-foreground/50'
                    }`}
                  >
                    {CARD_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>

            {cardType === 'credit' && (
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Límite de crédito (Opcional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="0.00"
                  className={inputClasses}
                />
              </div>
            )}

            {/* Form error */}
            {formError && (
              <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Actions: Cancel + Submit */}
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={closeForm}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button className="flex-1" onClick={handleSave} disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Guardando…
                  </>
                ) : (
                  <>
                    <CreditCard className="mr-2 size-4" />
                    {editingCardId ? 'Guardar Cambios' : 'Registrar Tarjeta'}
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              setIsAdding(true)
              onAddingChange?.(true)
            }}
          >
            <Plus className="mr-2 size-4" />
            Agregar Tarjeta
          </Button>
        )}
      </div>
    </section>
  )
}
