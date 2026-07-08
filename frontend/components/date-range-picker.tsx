"use client"

import { CalendarRange, X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface DateRangePickerProps {
  from: string
  to: string
  onFromChange: (value: string) => void
  onToChange: (value: string) => void
  onClear?: () => void
}

const dateInputClasses =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground transition-colors focus:border-ring/60 focus:outline-none focus:ring-2 focus:ring-ring/30 [color-scheme:dark]"

const labelClasses = "block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5"

export function DateRangePicker({
  from,
  to,
  onFromChange,
  onToChange,
  onClear,
}: DateRangePickerProps) {
  const hasValues = from || to

  return (
    <div className="rounded-xl border border-border bg-card/50 p-4 backdrop-blur-md">
      {/* Header row */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <CalendarRange className="h-3.5 w-3.5" />
          Rango de Fechas
        </div>
        {hasValues && onClear && (
          <button
            onClick={onClear}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3 w-3" />
            Limpiar
          </button>
        )}
      </div>

      {/* Inputs */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label className={labelClasses}>Desde</label>
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => onFromChange(e.target.value)}
            className={dateInputClasses}
          />
        </div>

        {/* Visual separator */}
        <div className="hidden items-end pb-2.5 sm:flex">
          <span className="text-xs text-muted-foreground/50">→</span>
        </div>

        <div className="flex-1">
          <label className={labelClasses}>Hasta</label>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => onToChange(e.target.value)}
            className={dateInputClasses}
          />
        </div>
      </div>

      {/* Range summary */}
      {from && to && (
        <p className="mt-3 text-xs text-muted-foreground">
          {(() => {
            const days = Math.round(
              (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000
            )
            return days >= 0
              ? `Período de ${days + 1} ${days === 0 ? "día" : "días"}`
              : "La fecha final debe ser posterior a la inicial"
          })()}
        </p>
      )}
    </div>
  )
}
