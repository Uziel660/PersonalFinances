'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { Wallet, LayoutGrid } from 'lucide-react'
import { SummaryCards } from '@/components/summary-cards'
import { MonthlyChart } from '@/components/monthly-chart'
import { CategoryPieChart } from '@/components/category-pie-chart'
import { TransactionForm } from '@/components/transaction-form'
import { TransactionsTable } from '@/components/transactions-table'
import { BudgetManager } from '@/components/budget-manager'
import { SubscriptionManager } from '@/components/subscription-manager'
import { SavingsGoals } from '@/components/savings-goals'
import { BackupSettingsCard } from '@/components/backup-settings-card'
import { EmailConnectionCard } from '@/components/email-connection-card'
import { BankCardsCard } from '@/components/bank-cards-card'
import { BankCardsCarousel } from '@/components/bank-cards-carousel'
import { authHeaders, getDashboardUrl } from '@/lib/auth'

// Lazy load: el JS del histórico se descarga solo cuando el usuario abre la pestaña.
const HistoricalView = dynamic(
  () => import('@/components/historical-view').then((m) => ({ default: m.HistoricalView })),
  { loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted" /> }
)

export default function Page() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'history' | 'plan' | 'settings'>('dashboard')
  const [cardFormOpen, setCardFormOpen] = useState(false)

  // Auto-procesar suscripciones pendientes al cargar la app
  useEffect(() => {
    fetch('/api/subscriptions/process', { method: 'POST', headers: { ...authHeaders() } }).catch(() => { })
  }, [])

  const playMeow = () => {
    if (typeof window === 'undefined') return
    const audio = new Audio('/meow.mp3')
    audio.volume = 0.3
    audio.playbackRate = 1.6
    audio.play().catch(() => {
      // Ignorar si el navegador bloquea el autoplay
    })
  }

  return (
    <div className="min-h-dvh bg-ledger-grid relative overflow-x-hidden text-[var(--color-text-primary)]">
      {/* Background Watermark — Kung Fu Cat inside financial workshop theme */}
      <div className="fixed top-1/4 -left-12 opacity-[0.03] pointer-events-none select-none z-0">
        <img src="/kungfu-cat.png" alt="" className="w-[500px] h-auto filter grayscale invert" aria-hidden="true" />
      </div>

      <header className="border-b border-amber-900/40 bg-amber-950/20 backdrop-blur-md sticky top-0 z-40">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg border border-amber-600/40 bg-amber-900/30 text-amber-400 shadow-xs">
              <Wallet className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-mono tracking-widest uppercase text-amber-400/80 font-semibold">LIBRO DE CONTABILIDAD</p>
              <h1 className="text-xl font-serif-title tracking-tight text-foreground">
                Finanzas Personales
              </h1>
            </div>
          </div>
          <a
            href={getDashboardUrl()}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-900/30 px-3.5 py-1.5 text-xs font-mono font-medium text-amber-300 transition-all hover:bg-amber-800/40 hover:text-amber-100 shadow-xs"
            title="Volver al AppHub Dashboard"
          >
            <LayoutGrid className="size-3.5 text-amber-400" />
            <span>Volver al Dashboard</span>
          </a>
        </div>
      </header >

      <main className="relative z-10 mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
        {/* Selector de Pestañas (Tab Switcher) */}
        <div className="inline-flex rounded-xl border border-amber-900/40 bg-amber-950/20 p-1 self-start select-none shadow-xs flex-wrap gap-1 font-mono text-xs">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`rounded-lg px-3.5 py-2 font-medium transition-all duration-200 cursor-pointer ${activeTab === 'dashboard'
              ? 'bg-amber-900/40 text-amber-200 border border-amber-600/40 shadow-xs font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-amber-900/20'
              }`}
          >
            Panel Principal
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`rounded-lg px-3.5 py-2 font-medium transition-all duration-200 cursor-pointer ${activeTab === 'history'
              ? 'bg-amber-900/40 text-amber-200 border border-amber-600/40 shadow-xs font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-amber-900/20'
              }`}
          >
            Histórico
          </button>
          <button
            onClick={() => setActiveTab('plan')}
            className={`rounded-lg px-3.5 py-2 font-medium transition-all duration-200 cursor-pointer ${activeTab === 'plan'
              ? 'bg-amber-900/40 text-amber-200 border border-amber-600/40 shadow-xs font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-amber-900/20'
              }`}
          >
            Planificación
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`rounded-lg px-3.5 py-2 font-medium transition-all duration-200 cursor-pointer ${activeTab === 'settings'
              ? 'bg-amber-900/40 text-amber-200 border border-amber-600/40 shadow-xs font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-amber-900/20'
              }`}
          >
            Ajustes
          </button>
        </div>

        {activeTab === 'dashboard' && (
          <div className="flex flex-col gap-6 animate-fade-in">
            <BankCardsCarousel onAddCard={() => {
              setCardFormOpen(true)
              setActiveTab('settings')
            }} />
            <SummaryCards />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 flex flex-col gap-6">
                <div className="flex-1 flex flex-col">
                  <MonthlyChart />
                </div>
                <div className="flex-1 flex flex-col">
                  <CategoryPieChart />
                </div>
              </div>
              <div className="flex flex-col gap-6">
                <TransactionForm />
                <SavingsGoals />
              </div>
            </div>

            <TransactionsTable />
          </div>
        )}

        {activeTab === 'history' && <HistoricalView />}

        {activeTab === 'plan' && (
          <div className="flex flex-col gap-6 animate-fade-in">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <BudgetManager />
              <SubscriptionManager />
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="flex flex-col gap-6 animate-fade-in">
            {/* Sección de Integraciones */}
            <div>
              <h2 className="text-base font-serif font-medium text-foreground mb-3 flex items-center gap-2">
                <span className="font-mono text-xs text-accent"></span> Integraciones & Cuentas
              </h2>
              <div className="grid gap-6 md:grid-cols-2">
                <EmailConnectionCard />
                <BankCardsCard initiallyAdding={cardFormOpen} onAddingChange={setCardFormOpen} />
              </div>
            </div>

            {/* Sección General */}
            <div>
              <h2 className="text-base font-serif font-medium text-foreground mb-3 flex items-center gap-2">
                <span className="font-mono text-xs text-accent"></span> Respaldo & Seguridad
              </h2>
              <div className="max-w-md">
                <BackupSettingsCard />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Gatito Kung Fu decorativo flotante en la esquina inferior derecha */}
      <div className="fixed bottom-3 right-3 z-50 pointer-events-none select-none opacity-40 hover:opacity-100 transition-all duration-300">
        <img
          src="/kungfu-cat.png"
          alt="Kung Fu Cat"
          onClick={playMeow}
          className="w-20 h-auto md:w-28 pointer-events-auto filter drop-shadow-lg hover:scale-105 active:scale-95 transition-transform duration-150 cursor-pointer"
        />
      </div>
    </div >
  )
}
