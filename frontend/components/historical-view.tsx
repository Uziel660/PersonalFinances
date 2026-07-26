"use client"

import { useState, useMemo } from "react"
import useSWR, { useSWRConfig } from "swr"
import { Button } from "@/components/ui/button"
import {
  Trash2,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  Calendar,
  Filter,
  Pencil,
} from "lucide-react"
import { fetcher, formatCurrency, formatDate, readErrorMessage, type Category, type Transaction, type PaginatedResponse } from "@/lib/api"
import { DateRangePicker } from "./date-range-picker"
import { SearchAndPagination } from "./search-pagination"
import { EditTransactionModal } from "./edit-transaction-modal"

const inputClasses =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/60"

export function HistoricalView() {
  const { mutate } = useSWRConfig()

  // Filters
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [type, setType] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [tags, setTags] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [page, setPage] = useState(1)

  // Edit Modal State
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)

  // Delete State
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const { data: categories } = useSWR<Category[]>("/api/categories", fetcher)

  const filteredCategories = useMemo(() => {
    if (!categories) return []
    if (!type) return categories
    return categories.filter((c) => c.type === type)
  }, [categories, type])

  const handleFilterChange = (setter: any, val: any) => {
    setter(val)
    setPage(1)
  }

  // Paginated URL
  const url = useMemo(() => {
    const queryParams = new URLSearchParams()
    // Si queremos que los filtros de rango de fechas afecten a la lista directamente en SQL, 
    // tendríamos que agregarlo en backend server.js en GET /transactions. 
    // Como el server actual solo soporta year y month, lo dejaremos que busque localmente 
    // o aplicamos year y month si las fechas coinciden, pero lo mejor es agregar start/end en server.
    // Por el momento, si no los tenemos en server, solo filtra visualmente o usar search.
    if (type) queryParams.append("type", type)
    if (categoryId) queryParams.append("category_id", categoryId)
    if (tags) queryParams.append("tags", tags)
    if (searchTerm) queryParams.append("search", searchTerm)
    
    // Pagination params
    queryParams.append("page", String(page))
    queryParams.append("limit", "20")

    return `/api/transactions?${queryParams.toString()}`
  }, [type, categoryId, tags, searchTerm, page])

  const { data: response, error, isLoading } = useSWR<PaginatedResponse<Transaction>>(url, fetcher)
  
  const transactions = response?.data ?? []
  const totalPages = response?.totalPages ?? 1

  // Real totals using the new range API (if dates are selected)
  const rangeUrl = (fromDate && toDate) ? `/api/summary/range?start=${fromDate}&end=${toDate}` : '/api/summary'
  const { data: summaryData } = useSWR(rangeUrl, fetcher)

  const totalIncome = summaryData?.total_income ?? 0
  const totalExpense = summaryData?.total_expense ?? 0
  const netBalance = summaryData?.balance ?? 0

  const handleDelete = async (id: number) => {
    if (!confirm("¿Estás seguro de que deseas eliminar esta transacción?")) return
    setDeletingId(id)
    setDeleteError(null)
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" })
      if (!res.ok) throw new Error(await readErrorMessage(res, "No se pudo eliminar la transacción"))
      await Promise.all([mutate(url), mutate(rangeUrl)])
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Error al eliminar")
    } finally {
      setDeletingId(null)
    }
  }

  const handleEdit = (tx: Transaction) => {
    setEditingTransaction(tx)
    setIsEditModalOpen(true)
  }

  const handleExportCSV = () => {
    const queryParams = new URLSearchParams()
    if (type) queryParams.append("type", type)
    if (categoryId) queryParams.append("category_id", categoryId)
    if (tags) queryParams.append("tags", tags)
    if (searchTerm) queryParams.append("search", searchTerm)
    window.location.assign(`/api/transactions/export?${queryParams.toString()}`)
  }

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      <EditTransactionModal
        transaction={editingTransaction}
        open={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSaved={() => {
          mutate(url)
          mutate(rangeUrl)
        }}
      />

      <section className="rounded-xl border border-border bg-card p-5">
        <header className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">Filtros de búsqueda</h2>
          </div>
          <Button variant="outline" size="sm" onClick={handleExportCSV}>
            Exportar CSV
          </Button>
        </header>

        <div className="flex flex-col gap-4">
          <DateRangePicker 
            from={fromDate}
            to={toDate}
            onFromChange={(v) => handleFilterChange(setFromDate, v)}
            onToChange={(v) => handleFilterChange(setToDate, v)}
            onClear={() => { setFromDate(""); setToDate(""); setPage(1) }}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="filter-type" className="text-sm font-medium text-foreground">Tipo</label>
              <select id="filter-type" className={inputClasses} value={type} onChange={(e) => { handleFilterChange(setType, e.target.value); setCategoryId("") }}>
                <option value="">Todos los tipos</option>
                <option value="income">Ingreso</option>
                <option value="expense">Gasto</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="filter-category" className="text-sm font-medium text-foreground">Categoría</label>
              <select id="filter-category" className={inputClasses} value={categoryId} onChange={(e) => handleFilterChange(setCategoryId, e.target.value)}>
                <option value="">Todas las categorías</option>
                {filteredCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="filter-tags" className="text-sm font-medium text-foreground">Etiqueta</label>
              <input id="filter-tags" type="text" className={inputClasses} placeholder="Ej. viaje" value={tags} onChange={(e) => handleFilterChange(setTags, e.target.value)} />
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-border bg-card p-5 hover:shadow-md transition-shadow duration-300">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Ingresos</p>
            <span className="flex size-9 items-center justify-center rounded-lg bg-income/15 text-income animate-pulse-slow">
              <ArrowUpRight className="size-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-income">{formatCurrency(totalIncome)}</p>
        </article>
        <article className="rounded-xl border border-border bg-card p-5 hover:shadow-md transition-shadow duration-300">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Gastos</p>
            <span className="flex size-9 items-center justify-center rounded-lg bg-expense/15 text-expense animate-pulse-slow">
              <ArrowDownRight className="size-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-expense">{formatCurrency(totalExpense)}</p>
        </article>
        <article className="rounded-xl border border-border bg-card p-5 hover:shadow-md transition-shadow duration-300">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Balance</p>
            <span className={`flex size-9 items-center justify-center rounded-lg ${netBalance >= 0 ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense'}`}>
              <Calendar className="size-5" aria-hidden="true" />
            </span>
          </div>
          <p className={`mt-3 text-3xl font-semibold tracking-tight ${netBalance >= 0 ? "text-income" : "text-expense"}`}>
            {netBalance >= 0 ? "+" : ""}{formatCurrency(netBalance)}
          </p>
        </article>
      </section>

      <section className="rounded-xl border border-border bg-card p-5">
        <header className="mb-6">
          <SearchAndPagination
            value={searchTerm}
            onChange={(val) => handleFilterChange(setSearchTerm, val)}
            currentPage={page}
            totalPages={totalPages}
            onPrev={() => setPage(p => Math.max(1, p - 1))}
            onNext={() => setPage(p => Math.min(totalPages, p + 1))}
          />
        </header>

        {deleteError && (
          <div className="mb-4 flex items-center justify-between gap-2 bg-destructive/10 px-5 py-3 text-sm text-destructive border border-destructive/20 rounded-lg">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{deleteError}</span>
            </div>
            <button type="button" onClick={() => setDeleteError(null)} className="text-xs font-semibold hover:underline cursor-pointer">Descartar</button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center justify-center gap-2 p-8 text-sm text-destructive border border-destructive/20 rounded-lg bg-destructive/10">
            <AlertCircle className="size-4" aria-hidden="true" />
            Ocurrió un error al cargar las transacciones:{" "}
            {error instanceof Error ? error.message : "error desconocido"}
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-border/50">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="px-5 py-3 font-medium">Fecha</th>
                <th scope="col" className="px-5 py-3 font-medium">Descripción</th>
                <th scope="col" className="px-5 py-3 font-medium">Categoría</th>
                <th scope="col" className="px-5 py-3 font-medium">Tipo</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Monto</th>
                <th scope="col" className="px-5 py-3 text-center font-medium w-24">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-border/50">
                  <td className="px-5 py-3.5" colSpan={6}><div className="h-5 w-full animate-pulse rounded bg-muted" /></td>
                </tr>
              ))}

              {!isLoading && transactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-muted-foreground bg-muted/20">
                    No se encontraron transacciones con los filtros seleccionados.
                  </td>
                </tr>
              )}

              {!isLoading && transactions.map((transaction) => {
                const isIncome = transaction.type === "income"
                return (
                  <tr key={transaction.id} className="border-b border-border/50 last:border-0 hover:bg-muted/40 transition-colors">
                    <td className="whitespace-nowrap px-5 py-3.5 text-muted-foreground">{formatDate(transaction.date)}</td>
                    <td className="px-5 py-3.5 font-medium text-foreground">
                      <div className="flex flex-col gap-1">
                        <span>{transaction.description}</span>
                        {transaction.tags && (
                          <div className="flex flex-wrap gap-1">
                            {transaction.tags.split(',').map(tag => {
                              const trimmedTag = tag.trim()
                              if (!trimmedTag) return null
                              return <span key={trimmedTag} className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground border border-border/50">#{trimmedTag}</span>
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">{transaction.category_name}</td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${isIncome ? "bg-income/15 text-income" : "bg-expense/15 text-expense"}`}>
                        {isIncome ? <ArrowUpRight className="size-3" aria-hidden="true" /> : <ArrowDownRight className="size-3" aria-hidden="true" />}
                        {isIncome ? "Ingreso" : "Gasto"}
                      </span>
                    </td>
                    <td className={`whitespace-nowrap px-5 py-3.5 text-right font-semibold tabular-nums ${isIncome ? "text-income" : "text-expense"}`}>
                      {isIncome ? "+" : "−"}{formatCurrency(transaction.amount_decimal)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Button variant="outline" size="icon-xs" onClick={() => handleEdit(transaction)} title="Editar transacción">
                          <Pencil className="size-3 text-muted-foreground" />
                        </Button>
                        <Button variant="destructive" size="icon-xs" onClick={() => handleDelete(transaction.id)} disabled={deletingId === transaction.id} title="Eliminar transacción">
                          {deletingId === transaction.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
