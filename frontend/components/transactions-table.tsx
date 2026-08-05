'use client'

import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { AlertCircle, ArrowDownRight, ArrowUpRight, Trash2, Loader2, Pencil } from 'lucide-react'
import { fetcher, formatCurrency, formatDate, type Transaction } from '@/lib/api'
import { authHeaders } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { EditTransactionModal } from './edit-transaction-modal'

export function TransactionsTable() {
  const { data, error, isLoading } = useSWR<Transaction[]>('/api/transactions', fetcher)
  const { mutate } = useSWRConfig()
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Edit Modal State
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)

  async function handleDelete(id: number) {
    if (!confirm('¿Estás seguro de que deseas eliminar esta transacción?')) return
    setDeletingId(id)
    setDeleteError(null)

    try {
      const res = await fetch(`/api/transactions/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders() },
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? 'No se pudo eliminar la transacción.')
      }

      await Promise.all([
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
        mutate('/api/bank-cards'),
      ])
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Error al eliminar la transacción.')
    } finally {
      setDeletingId(null)
    }
  }

  const handleEdit = (tx: Transaction) => {
    setEditingTransaction(tx)
    setIsEditModalOpen(true)
  }

  return (
    <section className="rounded-xl border border-border bg-card/20 shadow-sm backdrop-blur-xs overflow-hidden">
      <header className="border-b border-border p-5 bg-card/10">
        <span className="text-[10px] font-mono tracking-widest uppercase text-accent/80">REGISTRO DE MOVIMIENTOS</span>
        <h2 className="text-base font-serif-title tracking-wide text-foreground">Actividad Reciente</h2>
      </header>
      
      {deleteError && (
        <div className="flex items-center justify-between gap-2 bg-destructive/10 px-5 py-3 text-xs font-mono text-destructive border-b border-border">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{deleteError}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setDeleteError(null)} 
            className="text-xs font-semibold hover:underline cursor-pointer"
          >
            Descartar
          </button>
        </div>
      )}

      {error ? (
        <div className="flex items-center justify-center gap-2 p-8 text-xs font-mono text-destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          No se pudo cargar el historial. Verifica tu conexión.
        </div>
      ) : isLoading || !data ? (
         <div className="flex flex-col gap-3 p-5">
           {[0, 1, 2, 3].map((i) => (
             <div key={i} className="h-10 animate-pulse rounded-lg bg-card/10 border border-border" />
           ))}
         </div>
      ) : data.length === 0 ? (
        <p className="p-8 text-center text-xs font-mono text-muted-foreground">
          Aún no hay transacciones. Registra la primera con el asiento contable.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-sans">
            <thead>
              <tr className="border-b border-border text-left text-[11px] font-mono uppercase tracking-wider text-accent/80 bg-card/30">
                <th scope="col" className="px-5 py-3 font-medium">Fecha</th>
                <th scope="col" className="px-5 py-3 font-medium">Descripción</th>
                <th scope="col" className="px-5 py-3 font-medium">Categoría</th>
                <th scope="col" className="px-5 py-3 font-medium">Cuenta</th>
                <th scope="col" className="px-5 py-3 font-medium">Tipo</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Monto</th>
                <th scope="col" className="px-5 py-3 text-center font-medium w-20">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.slice(0, 10).map((transaction) => {
                const isIncome = transaction.type === 'income'
                return (
              <tr
                key={transaction.id}
                className="hover:bg-card/20 transition-colors"
              >
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-mono text-muted-foreground">
                      {formatDate(transaction.date)}
                    </td>
                    <td className="px-5 py-3 font-medium text-foreground">
                      <div className="flex flex-col gap-1">
                        <span>{transaction.description}</span>
                        {transaction.tags && (
                          <div className="flex flex-wrap gap-1">
                            {transaction.tags.split(',').map(tag => {
                              const trimmedTag = tag.trim()
                              if (!trimmedTag) return null
                              return (
                                <span key={trimmedTag} className="inline-flex items-center rounded bg-card/40 px-1.5 py-0.5 text-[10px] font-mono text-accent/80 border border-border/30">
                                  #{trimmedTag}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">
                      {transaction.category_name}
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground font-mono">
                      {transaction.card_name ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span>{transaction.card_name}</span>
                          <span className="text-[10px] text-muted-foreground/70">
                            •••• {transaction.card_last_4}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground/60">Efectivo</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-mono font-medium ${
                          isIncome ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        ) : (
                          <ArrowDownRight className="size-3" aria-hidden="true" />
                        )}
                        {isIncome ? 'Ingreso' : 'Gasto'}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-3 text-right font-mono font-medium text-sm ${
                        isIncome ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isIncome ? '+' : '−'}
                      {formatCurrency(transaction.amount_decimal)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          variant="outline"
                          size="icon-xs"
                          onClick={() => handleEdit(transaction)}
                          title="Editar transacción"
                        >
                          <Pencil className="size-3 text-muted-foreground" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon-xs"
                          onClick={() => handleDelete(transaction.id)}
                          disabled={deletingId === transaction.id}
                          title="Eliminar transacción"
                        >
                          {deletingId === transaction.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Trash2 className="size-3" />
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <EditTransactionModal
        transaction={editingTransaction}
        open={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSaved={async () => {
          await Promise.all([
            mutate('/api/transactions'),
            mutate('/api/summary'),
            mutate('/api/summary/monthly'),
            mutate('/api/bank-cards'),
          ])
        }}
      />
    </section>
  )
}
