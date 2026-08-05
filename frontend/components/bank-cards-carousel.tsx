'use client'

import { useState, useRef } from 'react'
import useSWR from 'swr'
import { CreditCard, Eye, EyeOff, Plus, ShieldCheck, Landmark, Wallet, ChevronLeft, ChevronRight } from 'lucide-react'
import { fetcher } from '@/lib/api'
import { getBankTheme } from '@/lib/dominican-banks'

interface FinancialProduct {
  id: number
  bank_name: string
  last_4_digits: string
  card_type: 'debit' | 'credit' | 'savings'
  product_name: string | null
  currency: string
  brand: string | null
  balance: number
}

interface BankCardsCarouselProps {
  onAddCard: () => void
}

export function BankCardsCarousel({ onAddCard }: BankCardsCarouselProps) {
  const [showBalance, setShowBalance] = useState(true)
  const [filter, setFilter] = useState<'all' | 'accounts' | 'cards'>('all')
  const carouselRef = useRef<HTMLDivElement>(null)
  const { data: products = [], error, isLoading } = useSWR<FinancialProduct[]>('/api/bank-cards', fetcher)

  const filteredProducts = products.filter((product) => {
    if (filter === 'accounts') return product.card_type !== 'credit'
    if (filter === 'cards') return product.card_type === 'credit'
    return true
  })

  // Desplazamiento por botones
  const scroll = (direction: 'left' | 'right') => {
    if (!carouselRef.current) return
    const containerWidth = carouselRef.current.clientWidth
    carouselRef.current.scrollBy({
      left: direction === 'left' ? -containerWidth : containerWidth,
      behavior: 'smooth',
    })
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Estilos para una scrollbar ultra elegante en Webkit integrada en el contenedor */}
      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar {
          height: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(24, 24, 27, 0.4); /* zinc-900 con opacidad */
          border-radius: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(82, 82, 91, 0.8); /* zinc-600 */
          border-radius: 8px;
          cursor: pointer;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(113, 113, 122, 1); /* zinc-500 */
        }
      `}} />

      {/* Header del módulo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
           <div className="flex size-7 items-center justify-center rounded-md bg-accent/10 text-accent">
             <CreditCard className="size-4" />
           </div>
           <div>
              <p className="text-[10px] font-mono tracking-widest uppercase text-accent/80">REGISTRO FINANCIERO</p>
             <h3 className="text-base font-serif-title tracking-tight text-foreground">
               Mis Productos Financieros
             </h3>
           </div>
        </div>

        {/* Filtros + Flechas */}
        <div className="flex items-center justify-between sm:justify-end gap-2.5">
          <div className="inline-flex rounded-lg bg-muted/60 p-0.5 text-xs font-medium border border-border/40 select-none">
            <button
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
                Todos ({products.length})
            </button>
            <button
              onClick={() => setFilter('accounts')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filter === 'accounts'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Cuentas
            </button>
            <button
              onClick={() => setFilter('cards')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filter === 'cards'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Tarjetas
            </button>
          </div>

          <button
            onClick={() => setShowBalance(!showBalance)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors bg-muted/50 hover:bg-muted px-2 py-1 rounded-md border border-border/50 cursor-pointer"
            title={showBalance ? 'Ocultar saldos' : 'Mostrar saldos'}
          >
            {showBalance ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>

          {/* Flechas de navegación rápida */}
          <div className="flex items-center gap-1 bg-muted/40 p-0.5 rounded-md border border-border/50">
            <button
              onClick={() => scroll('left')}
              className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors cursor-pointer"
              title="Deslizar a la izquierda"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors cursor-pointer"
              title="Deslizar a la derecha"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 
        Carrusel Deslizable Nativo:
        - overflow-x-auto: Permite swipe nativo en trackpad y touch.
        - custom-scrollbar: Barra de desplazamiento visible y elegante en la base.
        - snap-x snap-mandatory: Fuerza a que las tarjetas se alineen perfectamente al terminar el scroll.
      */}
      <div
        ref={carouselRef}
        className="custom-scrollbar flex gap-4 overflow-x-auto pb-4 pt-1 snap-x snap-mandatory scroll-smooth rounded-xl border border-transparent focus:outline-none"
      >
        {isLoading && Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="h-[155px] w-full min-w-full shrink-0 animate-pulse rounded-xl bg-muted sm:min-w-[calc((100%-1rem)/2)] lg:min-w-[calc((100%-2rem)/3)]" />
        ))}

        {!isLoading && error && (
          <p className="w-full py-10 text-center text-sm text-destructive">No se pudieron cargar los productos financieros.</p>
        )}

        {!isLoading && !error && filteredProducts.map((prod) => {
          const isCredit = prod.card_type === 'credit'
          const IconComp = isCredit ? CreditCard : prod.card_type === 'savings' ? Landmark : Wallet
          const theme = getBankTheme(prod.bank_name, prod.card_type)
          const label = prod.product_name || (isCredit ? 'Tarjeta de crédito' : prod.card_type === 'savings' ? 'Cuenta de ahorro' : 'Cuenta de débito')

          return (
            <div
              key={prod.id}
              className={`relative flex h-[155px] w-full min-w-full shrink-0 snap-start flex-col justify-between overflow-hidden rounded-xl border bg-gradient-to-br p-4 text-zinc-100 shadow-xl transition-transform duration-300 hover:scale-[1.01] hover:shadow-2xl sm:w-[calc((100%-1rem)/2)] sm:min-w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] lg:min-w-[calc((100%-2rem)/3)] ledger-border ledger-gold-card ${theme.style}`}
            >
              {/* Reflejo metálico sutil */}
              <div className="absolute -top-16 -right-16 size-36 bg-gradient-to-b from-white/10 to-transparent rounded-full blur-xl group-hover:from-white/15 transition-colors pointer-events-none" />

              {/* Header de la tarjeta */}
              <div className="flex items-start justify-between z-10">
                <div>
                  <div className="flex items-center gap-1.5">
                    <IconComp className={`size-3.5 ${theme.accent}`} />
                    <p className="text-xs font-bold tracking-wider uppercase text-zinc-200">
                      {prod.bank_name}
                    </p>
                  </div>
                  <p className="text-[11px] text-zinc-400 font-medium truncate max-w-[160px]">
                    {label}
                  </p>
                </div>
                <span className="text-[9px] font-mono font-semibold tracking-widest uppercase text-zinc-300 bg-white/5 px-2 py-0.5 rounded border border-white/10 backdrop-blur-xs">
                  {isCredit ? prod.brand || 'Crédito' : prod.card_type === 'savings' ? 'Ahorros' : 'Débito'}
                </span>
              </div>

              {/* Chip metálico simulado + Números */}
              <div className="my-auto z-10 flex items-center justify-between">
                <div className="w-7 h-5 rounded-md bg-gradient-to-tr from-border/20 via-border/30 to-border/10 border border-border/30 flex items-center justify-center">
                  <div className="w-5 h-3 border border-border/20 rounded-xs grid grid-cols-2 gap-0.5 p-0.5">
                    <div className="bg-border/20 rounded-xs" />
                    <div className="bg-border/20 rounded-xs" />
                  </div>
                </div>

                <div className="font-mono text-xs tracking-widest text-zinc-400 flex items-center gap-1.5">
                  <span>••••</span>
                  <span className="font-bold text-zinc-100 text-sm">{prod.last_4_digits}</span>
                </div>
              </div>

              {/* Footer: Saldo */}
              <div className="z-10 flex items-end justify-between border-t border-white/10 pt-2">
                <div>
                  <p className="text-[9px] uppercase tracking-widest text-zinc-500 font-medium">
                    {isCredit ? 'Saldo Deuda' : 'Saldo Disponible'}
                  </p>
                  <p className="text-base font-bold tracking-tight text-white font-mono drop-shadow-sm">
                    {showBalance
                      ? `${prod.currency || 'RD$'} ${(prod.balance / 100).toLocaleString('es-DO', { minimumFractionDigits: 2 })}`
                      : `${prod.currency || 'RD$'} ••••••`}
                  </p>
                </div>

                <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                  <ShieldCheck className="size-3 text-income" />
                  <span className="font-mono text-[9px]">OK</span>
                </div>
              </div>
            </div>
          )
        })}

        {/* Tarjeta fantasma estilo Dark de añadir */}
        <button
          type="button"
          onClick={onAddCard}
          className="relative flex h-[155px] w-full min-w-full shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-800 bg-zinc-950/40 text-zinc-400 transition-colors hover:border-zinc-600 hover:bg-zinc-900/60 hover:text-zinc-200 sm:w-[calc((100%-1rem)/2)] sm:min-w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] lg:min-w-[calc((100%-2rem)/3)]"
          aria-label="Ir a configuración para añadir una tarjeta"
        >
          <div className="size-8 rounded-full bg-zinc-900 border border-zinc-700 group-hover:border-zinc-500 flex items-center justify-center shadow-xs transition-transform group-hover:scale-110">
            <Plus className="size-4" />
          </div>
          <span className="text-xs font-medium">Añadir Tarjeta</span>
        </button>
      </div>
    </div>
  )
}
