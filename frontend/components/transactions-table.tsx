'use client'

import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { AlertCircle, ArrowDownRight, ArrowUpRight, Trash2, Loader2 } from 'lucide-react'
import { fetcher, formatCurrency, formatDate, readErrorMessage, type Transaction } from '@/lib/api'
import { Button } from '@/components/ui/button'

export function TransactionsTable() {
  const { data, error, isLoading } = useSWR<Transaction[]>('/api/transactions', fetcher)
  const { mutate } = useSWRConfig()
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function handleDelete(id: number) {
    if (!confirm('¿Estás seguro de que deseas eliminar esta transacción?')) return
    setDeletingId(id)
    setDeleteError(null)

    try {
      const res = await fetch(`/api/transactions/${id}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'No se pudo eliminar la transacción.'))
      }

      await Promise.all([
        mutate('/api/transactions'),
        mutate('/api/summary'),
        mutate('/api/summary/monthly'),
      ])
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Error al eliminar la transacción.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="border-b border-border p-5">
        <h2 className="text-base font-semibold text-foreground">Historial de transacciones</h2>
        <p className="text-sm text-muted-foreground">Todos tus movimientos registrados</p>
      </header>

      {deleteError && (
        <div className="flex items-center justify-between gap-2 bg-destructive/10 px-5 py-3 text-sm text-destructive border-b border-border/50">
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
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          No se pudo cargar el historial: {error instanceof Error ? error.message : 'error desconocido'}
        </div>
      ) : isLoading || !data ? (
        <div className="flex flex-col gap-3 p-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          Aún no hay transacciones. Registra la primera con el formulario.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="px-5 py-3 font-medium">Fecha</th>
                <th scope="col" className="px-5 py-3 font-medium">Descripción</th>
                <th scope="col" className="px-5 py-3 font-medium">Categoría</th>
                <th scope="col" className="px-5 py-3 font-medium">Tipo</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Monto</th>
                <th scope="col" className="px-5 py-3 text-center font-medium w-20">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {data.map((transaction) => {
                const isIncome = transaction.type === 'income'
                return (
                  <tr
                    key={transaction.id}
                    className="border-b border-border/50 last:border-0 hover:bg-muted/40"
                  >
                    <td className="whitespace-nowrap px-5 py-3.5 text-muted-foreground">
                      {formatDate(transaction.date)}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-foreground">
                      <div className="flex flex-col gap-1">
                        <span>{transaction.description}</span>
                        {transaction.tags && (
                          <div className="flex flex-wrap gap-1">
                            {transaction.tags.split(',').map(tag => {
                              const trimmedTag = tag.trim()
                              if (!trimmedTag) return null
                              return (
                                <span key={trimmedTag} className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground border border-border/50">
                                  #{trimmedTag}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {transaction.category_name}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isIncome ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense'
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
                      className={`whitespace-nowrap px-5 py-3.5 text-right font-semibold tabular-nums ${
                        isIncome ? 'text-income' : 'text-expense'
                      }`}
                    >
                      {isIncome ? '+' : '−'}
                      {formatCurrency(transaction.amount_decimal)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-center">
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
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
