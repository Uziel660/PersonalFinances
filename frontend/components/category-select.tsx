'use client'

import { useState, useMemo } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Plus, Loader2, AlertCircle, Trash2 } from 'lucide-react'
import { fetcher, readErrorMessage, type Category } from '@/lib/api'

const inputClasses = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/60'

export function CategorySelect({ value, onChange, type, required = false }: {
  value: string; onChange: (v: string) => void; type: 'income' | 'expense'; required?: boolean
}) {
  const { data: categories, error } = useSWR<Category[]>('/api/categories', fetcher)
  const { mutate } = useSWRConfig()

  const [isCreating, setIsCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [loading, setLoading] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const list = useMemo(() => categories?.filter(c => c.type === type) ?? [], [categories, type])

  const handleCreate = async () => {
    if (!newName.trim()) return
    setLoading(true); setErrMsg('')
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), type, icon: type === 'income' ? 'ArrowUpRight' : 'ArrowDownRight' }),
      })
      if (!res.ok) throw new Error(await readErrorMessage(res, 'No se pudo crear la categoría'))
      const cat = await res.json()
      await mutate('/api/categories')
      onChange(String(cat.id))
      setIsCreating(false); setNewName('')
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'No se pudo crear la categoría')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('¿Eliminar esta categoría?')) return
    setErrMsg('')
    try {
      const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(await readErrorMessage(res, 'No se pudo eliminar la categoría'))
      await mutate('/api/categories')
      if (Number(value) === id) onChange('')
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'No se pudo eliminar la categoría')
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-foreground">Categoría</label>
        <button type="button" onClick={() => { setIsCreating(!isCreating); setNewName(''); setErrMsg('') }} className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
          <Plus className="size-3" /> Nueva categoría
        </button>
      </div>

      {isCreating ? (
        <div className="rounded-lg border border-border bg-muted/30 p-3 flex flex-col gap-2">
          <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Ej. Regalos" className={inputClasses} required disabled={loading} />
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setIsCreating(false)} className="px-2.5 py-1 text-xs font-medium border border-input rounded-md hover:bg-muted" disabled={loading}>Cancelar</button>
            <button type="button" onClick={handleCreate} className="px-2.5 py-1 text-xs font-medium bg-primary text-primary-foreground rounded-md hover:opacity-90 flex items-center gap-1" disabled={loading || !newName.trim()}>
              {loading ? <Loader2 className="size-3 animate-spin" /> : 'Guardar'}
            </button>
          </div>
          {errMsg && <p className="text-xs text-destructive flex items-center gap-1"><AlertCircle className="size-3 shrink-0" /> {errMsg}</p>}

          <div className="mt-3 pt-3 border-t border-border/60">
            <p className="text-[10px] font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Gestionar ({type === 'income' ? 'Ingresos' : 'Gastos'})</p>
            {list.length === 0 ? <p className="text-xs text-muted-foreground italic">Vacío</p> : (
              <ul className="flex flex-col gap-1 max-h-32 overflow-y-auto pr-1">
                {list.map(c => (
                  <li key={c.id} className="flex items-center justify-between text-xs px-2 py-1 rounded bg-muted/40 border border-border/40 hover:bg-muted/70 transition-colors">
                    <span className="font-medium text-foreground">{c.name}</span>
                    <button type="button" onClick={() => handleDelete(c.id)} className="text-muted-foreground hover:text-destructive p-0.5 rounded hover:bg-destructive/10 transition-colors"><Trash2 className="size-3" /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <>
          <select required={required} value={value} onChange={e => onChange(e.target.value)} disabled={!categories} className={inputClasses}>
            <option value="" disabled>{error ? 'Error al cargar' : categories ? 'Selecciona una categoría' : 'Cargando…'}</option>
            {list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {error && (
            <p className="text-xs text-destructive flex items-center gap-1">
              <AlertCircle className="size-3 shrink-0" />
              {error instanceof Error ? error.message : 'No se pudieron cargar las categorías'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
