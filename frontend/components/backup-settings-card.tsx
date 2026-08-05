"use client"

import { useState } from "react"
import { CloudUpload, CheckCircle2, AlertTriangle, Loader2, RefreshCw, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import useSWR from "swr"
import { authHeaders } from "@/lib/auth"

interface BackupStatus {
  success: boolean | null
  date: string | null  // ISO date string
  error: string | null
  isRunning?: boolean
}

const fetcher = (url: string) => fetch(url, { headers: { ...authHeaders() } }).then((r) => r.json())

function formatRelativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime()
  const minutes = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (minutes < 1) return "Hace un momento"
  if (hours < 1) return `Hace ${minutes} min`
  if (days < 1) return `Hace ${hours} ${hours === 1 ? "hora" : "horas"}`
  return `Hace ${days} ${days === 1 ? "día" : "días"}`
}

export function BackupSettingsCard() {
  const [isBacking, setIsBacking] = useState(false)
  const [triggerError, setTriggerError] = useState<string | null>(null)
  const [triggerSuccess, setTriggerSuccess] = useState(false)
  const [showFullError, setShowFullError] = useState(false)

  const { data: status, mutate } = useSWR<BackupStatus>("/api/backup/status", fetcher, {
    refreshInterval: 30_000,
  })

  const hasError = status?.success === false || !!status?.error || !!triggerError
  const lastDate = status?.date

  const handleBackup = async () => {
    setIsBacking(true)
    setTriggerError(null)
    setTriggerSuccess(false)
    try {
      const res = await fetch("/api/backup/run", { method: "POST", headers: { ...authHeaders() } })
      if (!res.ok) {
        const errJson = await res.json().catch(() => null)
        throw new Error(errJson?.error || "Fallo en la comunicación con el servidor")
      }
      setTriggerSuccess(true)
      await mutate()
    } catch (err) {
      setTriggerError(err instanceof Error ? err.message : "Error inesperado")
    } finally {
      setIsBacking(false)
    }
  }

  const activeError = triggerError || status?.error

  return (
    <div className="rounded-2xl border border-border/50 bg-card p-5">
      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <CloudUpload className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-serif-title tracking-wide text-foreground">Copia de Seguridad</p>
            <p className="text-xs text-muted-foreground">Google Drive · Service Account</p>
          </div>
        </div>

        {/* Status badge */}
        <div className="mt-0.5">
          {hasError ? (
            <span className="flex items-center gap-1 rounded-full bg-expense/10 px-2.5 py-1 text-xs font-medium text-expense">
              <AlertTriangle className="h-3 w-3" />
              Error
            </span>
          ) : status?.success === true ? (
            <span className="flex items-center gap-1 rounded-full bg-income/10 px-2.5 py-1 text-xs font-medium text-income">
              <CheckCircle2 className="h-3 w-3" />
              OK
            </span>
          ) : (
            <span className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Sin Estado
            </span>
          )}
        </div>
      </div>

      {/* Divider */}
      <div className="mb-4 border-t border-border/50" />

      {/* Last backup info */}
      <div className="mb-5">
        {lastDate ? (
          <div className="flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
            <p className={`text-sm ${hasError ? "text-expense" : "text-muted-foreground"}`}>
              Último respaldo:{" "}
              <span className="font-medium">
                {hasError
                  ? "Falló · " + formatRelativeTime(lastDate)
                  : formatRelativeTime(lastDate)}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Sin respaldos registrados aún.</p>
        )}

        {activeError && (
          <div className="mt-3 rounded-xl border border-expense/20 bg-expense/5 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-expense uppercase tracking-wider">
                Detalle del Error
              </span>
              <button
                type="button"
                onClick={() => setShowFullError(!showFullError)}
                className="flex items-center gap-1 text-xs font-medium text-expense/80 hover:text-expense hover:underline"
              >
                {showFullError ? (
                  <>
                    Ocultar <ChevronUp className="h-3 w-3" />
                  </>
                ) : (
                  <>
                    Ver código <ChevronDown className="h-3 w-3" />
                  </>
                )}
              </button>
            </div>
            
            <p className="mt-1.5 text-sm text-foreground/90 font-medium">
              El respaldo automático no pudo completarse.
            </p>

            {showFullError && (
              <pre className="mt-2 overflow-x-auto rounded bg-background/50 p-2 text-[11px] font-mono text-expense border border-expense/10 whitespace-pre-wrap break-all">
                {activeError}
              </pre>
            )}
          </div>
        )}

        {triggerSuccess && (
          <p className="mt-2 rounded-lg bg-income/10 px-3 py-2 text-xs text-income">
            ¡Respaldo iniciado correctamente!
          </p>
        )}
      </div>

      {/* Action */}
      <Button
        className="w-full"
        onClick={handleBackup}
        disabled={isBacking || status?.isRunning}
      >
        {isBacking || status?.isRunning ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Respaldando…
          </>
        ) : (
          <>
            <CloudUpload className="mr-2 h-4 w-4" />
            Respaldar Ahora
          </>
        )}
      </Button>
    </div>
  )
}
