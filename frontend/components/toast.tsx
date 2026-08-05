'use client'

import { useState, useEffect, useCallback, createContext, useContext, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, X, Info } from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────────────────

type ToastVariant = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  message: string
  variant: ToastVariant
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant) => void
}

// ─── Context ────────────────────────────────────────────────────────────────────

const ToastContext = createContext<ToastContextValue | null>(null)

let _counter = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = ++_counter
      setToasts((prev) => [...prev, { id, message, variant }])
      // Auto-dismiss after 4 seconds
      setTimeout(() => dismiss(id), 4000)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}

      {/* Toast container — fixed bottom-center */}
      <div className="fixed bottom-4 left-1/2 z-[9999] flex -translate-x-1/2 flex-col items-center gap-2 pointer-events-none">
        {toasts.map((t) => (
          <ToastItemComp key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/** Hook to fire toasts from any client component. */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within a <ToastProvider>')
  return ctx
}

// ─── Single toast ───────────────────────────────────────────────────────────────

const VARIANT_STYLES: Record<ToastVariant, { icon: typeof CheckCircle2; ring: string; bg: string }> = {
  success: {
    icon: CheckCircle2,
    ring: 'ring-income/30',
    bg: 'bg-income/15 text-income',
  },
  error: {
    icon: AlertTriangle,
    ring: 'ring-destructive/30',
    bg: 'bg-destructive/15 text-destructive',
  },
  info: {
    icon: Info,
    ring: 'ring-debit/30',
    bg: 'bg-debit/15 text-debit',
  },
}

function ToastItemComp({
  item,
  onDismiss,
}: {
  item: ToastItem
  onDismiss: () => void
}) {
  const { icon: Icon, ring, bg } = VARIANT_STYLES[item.variant]

  // Fade-out animation on mount then fade-in
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div
      role="alert"
      className={`
        pointer-events-auto flex items-center gap-3 rounded-xl border border-white/10
        px-4 py-3 shadow-lg backdrop-blur-xl
        bg-card/80 ring-1 ${ring}
        transition-[transform,opacity] duration-300 ease-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}
      `}
    >
      <span className={`flex size-7 shrink-0 items-center justify-center rounded-md ${bg}`}>
        <Icon className="size-4" />
      </span>
      <p className="text-sm text-foreground pr-2">{item.message}</p>
      <button
        onClick={onDismiss}
        className="ml-1 shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Cerrar"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
