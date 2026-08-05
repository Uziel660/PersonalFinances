"use client"

import { useState } from "react"
import { X, DollarSign, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import useSWR from "swr"
import { authHeaders } from "@/lib/auth"

interface Category {
  id: number
  name: string
  type: "income" | "expense"
  icon?: string
}

interface BankCard {
  id: number
  bank_name: string
  last_4_digits: string
  card_type: "debit" | "credit" | "savings"
}

interface Transaction {
  id: number
  amount_decimal: number
  type: "income" | "expense"
  description: string
  date: string
  category_id: number
  tags?: string
  card_id?: number | null
}

interface EditTransactionModalProps {
  transaction: Transaction | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}

const fetcher = (url: string) => fetch(url, { headers: { ...authHeaders() } }).then((r) => r.json())

const inputClasses =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-ring/60 focus:outline-none focus:ring-2 focus:ring-ring/30"

const labelClasses = "block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5"

type EditTransactionFormProps = Omit<EditTransactionModalProps, "open" | "transaction"> & {
  transaction: Transaction
}

function EditTransactionForm({
  transaction,
  onClose,
  onSaved,
}: EditTransactionFormProps) {
  const [amount, setAmount] = useState(() => String(transaction.amount_decimal))
  const [description, setDescription] = useState(() => transaction.description)
  const [categoryId, setCategoryId] = useState(() => String(transaction.category_id))
  const [type, setType] = useState<"income" | "expense">(() => transaction.type)
  const [date, setDate] = useState(() => transaction.date)
  const [tags, setTags] = useState(() => transaction.tags ?? "")
  const [cardId, setCardId] = useState(() => transaction.card_id ? String(transaction.card_id) : "")
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: categories } = useSWR<Category[]>("/api/categories", fetcher)
  const { data: bankCards } = useSWR<BankCard[]>("/api/bank-cards", fetcher)

  const filteredCategories = categories?.filter((c) => c.type === type) ?? []

  const handleSave = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/transactions/${transaction.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          amount: parseFloat(amount),
          description,
          category_id: parseInt(categoryId),
          type,
          date,
          tags,
          card_id: cardId ? Number(cardId) : null,
        }),
      })
      if (!res.ok) throw new Error("No se pudo guardar los cambios")
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* Modal container */}
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Editar Transacción</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Modifica los campos y guarda los cambios</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Type toggle */}
        <div className="mb-5">
          <label className={labelClasses}>Tipo</label>
          <div className="flex rounded-xl border border-border p-1">
            {(["expense", "income"] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setType(t)
                  setCategoryId("")
                }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  type === t
                    ? t === "income"
                      ? "bg-income/20 text-income"
                      : "bg-expense/20 text-expense"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t === "income" ? "Ingreso" : "Gasto"}
              </button>
            ))}
          </div>
        </div>

        {/* Amount */}
        <div className="mb-4">
          <label className={labelClasses}>Monto</label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              min="0"
              step="0.01"
              className={`${inputClasses} pl-9 text-xl font-semibold`}
            />
          </div>
        </div>

        {/* Description */}
        <div className="mb-4">
          <label className={labelClasses}>Descripción</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej: Supermercado Nacional"
            className={inputClasses}
          />
        </div>

        {/* Category */}
        <div className="mb-4">
          <label className={labelClasses}>Categoría</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={inputClasses}
          >
            <option value="">Selecciona una categoría</option>
            {filteredCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Card / account */}
        {bankCards && bankCards.length > 0 && (
          <div className="mb-4">
            <label className={labelClasses}>
              Cuenta / Tarjeta <span className="normal-case font-normal opacity-60">(opcional)</span>
            </label>
            <select
              value={cardId}
              onChange={(e) => setCardId(e.target.value)}
              className={inputClasses}
            >
              <option value="">Ninguna</option>
              {bankCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.bank_name} (•• {card.last_4_digits})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Tags */}
        <div className="mb-4">
          <label className={labelClasses}>Etiquetas</label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="ej: comida, urgente, mes"
            className={inputClasses}
          />
          <p className="mt-1 text-xs text-muted-foreground">Separa las etiquetas con comas</p>
        </div>

        {/* Date */}
        <div className="mb-5">
          <label className={labelClasses}>Fecha</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClasses}
          />
        </div>

        {/* Error */}
        {error && (
          <p className="mb-4 rounded-lg bg-expense/10 px-3 py-2 text-xs text-expense">
            {error}
          </p>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={onClose} disabled={isSaving}>
            Cancelar
          </Button>
          <Button className="flex-1" onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Guardando…
              </>
            ) : (
              "Guardar Cambios"
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function EditTransactionModal({ transaction, open, onClose, onSaved }: EditTransactionModalProps) {
  if (!open || !transaction) return null

  return <EditTransactionForm key={transaction.id} transaction={transaction} onClose={onClose} onSaved={onSaved} />
}
