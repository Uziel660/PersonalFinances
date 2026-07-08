"use client"

import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"

interface SearchAndPaginationProps {
  value: string
  onChange: (value: string) => void
  currentPage: number
  totalPages: number
  onPrev: () => void
  onNext: () => void
}

export function SearchAndPagination({
  value,
  onChange,
  currentPage,
  totalPages,
  onPrev,
  onNext,
}: SearchAndPaginationProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {/* Search */}
      <div className="relative max-w-sm flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Buscar transacciones..."
          className="h-10 w-full rounded-xl border border-border bg-muted/30 pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-ring/60 focus:bg-background focus:outline-none focus:ring-2 focus:ring-ring/30"
        />
      </div>

      {/* Pagination */}
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onPrev}
          disabled={currentPage <= 1}
          className="rounded-lg text-xs"
        >
          Anterior
        </Button>
        <span className="min-w-[6rem] text-center text-sm text-muted-foreground">
          Página {currentPage} de {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={onNext}
          disabled={currentPage >= totalPages}
          className="rounded-lg text-xs"
        >
          Siguiente
        </Button>
      </div>
    </div>
  )
}
