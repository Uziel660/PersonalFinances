'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { AlertCircle, Wallet } from 'lucide-react'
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

  const [subscriptionWarning, setSubscriptionWarning] = useState<string | null>(null)

  // Auto-procesar suscripciones pendientes al cargar la app
  useEffect(() => {
    const process = async () => {
      try {
        const res = await fetch('/api/subscriptions/process', { method: 'POST' })
        const body = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(body?.error ?? `Error ${res.status}`)
        }
        // 207: algunas suscripciones no se pudieron cobrar.
        if (Array.isArray(body?.errors) && body.errors.length > 0) {
          throw new Error(
            body.errors.map((e: { name?: string; error: string }) => `${e.name ?? ''}: ${e.error}`).join(' · ')
          )
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'error desconocido'
        console.error('Fallo al procesar las suscripciones automáticas:', err)
        setSubscriptionWarning(`No se pudieron procesar las suscripciones automáticas — ${message}`)
      }
    }
    process()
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
        {subscriptionWarning && (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{subscriptionWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setSubscriptionWarning(null)}
              className="text-xs font-semibold hover:underline cursor-pointer"
            >
              Descartar
            </button>
          </div>
        )}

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
