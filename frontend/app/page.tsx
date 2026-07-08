'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { Wallet } from 'lucide-react'
import { SummaryCards } from '@/components/summary-cards'
import { MonthlyChart } from '@/components/monthly-chart'
import { CategoryPieChart } from '@/components/category-pie-chart'
import { TransactionForm } from '@/components/transaction-form'
import { TransactionsTable } from '@/components/transactions-table'
import { BudgetManager } from '@/components/budget-manager'
import { SubscriptionManager } from '@/components/subscription-manager'
import { SavingsGoals } from '@/components/savings-goals'
import { BackupSettingsCard } from '@/components/backup-settings-card'

// Lazy load: el JS del histórico se descarga solo cuando el usuario abre la pestaña.
const HistoricalView = dynamic(
  () => import('@/components/historical-view').then((m) => ({ default: m.HistoricalView })),
  { loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted" /> }
)

export default function Page() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'history' | 'plan' | 'settings'>('dashboard')

  // Auto-procesar suscripciones pendientes al cargar la app
  useEffect(() => {
    fetch('/api/subscriptions/process', { method: 'POST' }).catch(() => {})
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
    <div className="min-h-dvh">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-5 sm:px-6">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Wallet className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Finanzas Personales
            </h1>
            <p className="text-sm text-muted-foreground">Tu portal de control financiero</p>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
        {/* Selector de Pestañas (Tab Switcher) */}
        <div className="inline-flex rounded-lg bg-muted p-1 self-start select-none shadow-inner flex-wrap">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-card text-foreground shadow-sm scale-100'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted-foreground/5'
            }`}
          >
            Panel de control
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-card text-foreground shadow-sm scale-100'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted-foreground/5'
            }`}
          >
            Histórico Completo
          </button>
          <button
            onClick={() => setActiveTab('plan')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 cursor-pointer ${
              activeTab === 'plan'
                ? 'bg-card text-foreground shadow-sm scale-100'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted-foreground/5'
            }`}
          >
            Planificación
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200 cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-card text-foreground shadow-sm scale-100'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted-foreground/5'
            }`}
          >
            Configuración
          </button>
        </div>

        {activeTab === 'dashboard' && (
          <div className="flex flex-col gap-6 animate-fade-in">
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
            <div className="max-w-md">
              <BackupSettingsCard />
            </div>
          </div>
        )}
      </main>

      {/* Gatito Kung Fu decorativo flotante en la esquina inferior derecha */}
      <div className="fixed bottom-4 right-4 z-50 pointer-events-none select-none opacity-40 hover:opacity-100 transition-opacity duration-300">
        <img
          src="/kungfu-cat.png"
          alt="Kung Fu Cat"
          onClick={playMeow}
          className="w-24 h-auto md:w-36 pointer-events-auto filter drop-shadow-md active:scale-95 transition-transform duration-150 cursor-pointer"
        />
      </div>
    </div>
  )
}
