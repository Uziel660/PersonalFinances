'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Mail, Trash2, Loader2, Plug, AlertCircle, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/toast'
import { fetcher } from '@/lib/api'
import { authHeaders } from '@/lib/auth'

// ─── Types ──────────────────────────────────────────────────────────────────────

interface EmailIntegration {
  id: number
  provider: 'gmail' | 'outlook'
  email_address: string
  status: 'active' | 'error' | 'pending'
  created_at: string
  updated_at: string
}

// ─── Component ──────────────────────────────────────────────────────────────────

export function EmailConnectionCard() {
  const { mutate } = useSWRConfig()
  const { toast } = useToast()
  const [isConnecting, setIsConnecting] = useState(false)
  const [importingId, setImportingId] = useState<number | null>(null)
  const oauthTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const { data: integrations, error, isLoading } = useSWR<EmailIntegration[]>('/api/email-integrations', fetcher)

  const openOAuthPopup = useCallback(async (provider: string) => {
    setIsConnecting(true)
    try {
      const res = await fetch(`/api/email-integrations/auth/${provider}`, {
        headers: { ...authHeaders() }
      })
      if (res.status === 401) {
        toast('Sesión expirada. Por favor inicia sesión de nuevo.', 'error')
        return
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `Error al iniciar conexión con ${provider}`)
      }
      const { authUrl } = await res.json()
      // Open OAuth in a popup window
      const width = 500
      const height = 600
      const left = window.screenX + (window.outerWidth - width) / 2
      const top = window.screenY + (window.outerHeight - height) / 2
      const popup = window.open(
        authUrl,
        `${provider}OAuth`,
        `width=${width},height=${height},left=${left},top=${top},popup=1`
      )

      if (!popup) {
        toast('El navegador bloqueó el popup. Intenta de nuevo.', 'error')
        return
      }

      // Poll for popup closure to refresh the list
      if (oauthTimerRef.current) clearInterval(oauthTimerRef.current)
      oauthTimerRef.current = setInterval(() => {
        if (popup.closed) {
          if (oauthTimerRef.current) clearInterval(oauthTimerRef.current)
          oauthTimerRef.current = null
          setIsConnecting(false)
          mutate('/api/email-integrations')
          toast('Verificando conexión...', 'info')
        }
      }, 500)
    } catch (err: any) {
      setIsConnecting(false)
      toast(err.message || 'No se pudo iniciar la conexión.', 'error')
    }
  }, [mutate, toast])

  useEffect(() => () => {
    if (oauthTimerRef.current) clearInterval(oauthTimerRef.current)
  }, [])

  const handleConnectGoogle = useCallback(() => openOAuthPopup('google'), [openOAuthPopup])
  const handleConnectOutlook = useCallback(() => openOAuthPopup('outlook'), [openOAuthPopup])

  const handleDelete = useCallback(async (id: number) => {
    if (!confirm('¿Eliminar esta integración de correo?')) return
    try {
      const res = await fetch(`/api/email-integrations/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders() }
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')
      mutate('/api/email-integrations')
      toast('Integración eliminada.', 'success')
    } catch (err: any) {
      toast(err.message || 'Error al eliminar la integración.', 'error')
    }
  }, [mutate, toast])

  const handleTest = useCallback(async (id: number) => {
    try {
      const res = await fetch(`/api/email-integrations/${id}/test`, {
        method: 'POST',
        headers: { ...authHeaders() }
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Fallo en la prueba')
      mutate('/api/email-integrations')
      toast(data.message || 'Conexión verificada correctamente.', 'success')
    } catch (err: any) {
      toast(err.message || 'No se pudo verificar la conexión.', 'error')
    }
  }, [mutate, toast])

  const handleImport = useCallback(async (id: number) => {
    setImportingId(id);
    try {
      const res = await fetch(`/api/email-integrations/${id}/import`, {
        method: 'POST',
        headers: { ...authHeaders() },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Fallo al importar emails');
      mutate('/api/email-integrations');
      toast(data.message || 'Emails importados correctamente.', 'success');
    } catch (err: any) {
      toast(err.message || 'No se pudo importar los emails.', 'error');
    } finally {
      setImportingId(null);
    }
  }, [mutate, toast]);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
          <Mail className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-serif-title tracking-wide">Conexión de Correo</h2>
          <p className="text-sm text-muted-foreground">
            Conecta tu Gmail u Outlook para importar transacciones bancarias automáticamente.
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {/* Connect Buttons */}
        <Button
          variant="outline"
          className="w-full justify-center gap-2"
          onClick={handleConnectGoogle}
          disabled={isConnecting}
        >
          {isConnecting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <>
              <Plug className="size-4" />
              Conectar con Gmail
            </>
          )}
        </Button>

        <Button
          variant="outline"
          className="w-full justify-center gap-2"
          onClick={handleConnectOutlook}
          disabled={isConnecting}
        >
          {isConnecting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <>
              <Mail className="size-4" />
              Conectar con Outlook
            </>
          )}
        </Button>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Solo se solicita permiso de lectura de correos. Tus credenciales se almacenan de forma segura.
        </p>
      </div>

      {/* Integrations List */}
      <div className="mt-5">
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Cargando integraciones...
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            Error al cargar integraciones.
          </div>
        )}

        {!isLoading && !error && integrations && integrations.length > 0 && (
          <div className="space-y-2">
            {integrations.map((integ) => (
              <div
                key={integ.id}
                className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <Mail className="size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{integ.email_address}</p>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block size-2 rounded-full ${
                          integ.status === 'active'
                            ? 'bg-income'
                            : integ.status === 'pending'
                            ? 'bg-warning'
                            : 'bg-destructive'
                        }`}
                        title={
                          integ.status === 'active'
                            ? 'Conectado'
                            : integ.status === 'pending'
                            ? 'Pendiente'
                            : 'Error de conexión'
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        {integ.status === 'active'
                          ? 'Conectado'
                          : integ.status === 'pending'
                          ? 'Pendiente'
                          : 'Error'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleImport(integ.id)}
                    disabled={importingId === integ.id}
                    className="gap-1.5 text-xs"
                  >
                    {importingId === integ.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Mail className="size-3.5" />
                    )}
                    Importar Emails
                  </Button>
                  <button
                    onClick={() => handleTest(integ.id)}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    title="Verificar conexión"
                  >
                    <ShieldCheck className="size-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(integ.id)}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    title="Eliminar integración"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isLoading && !error && (!integrations || integrations.length === 0) && (
          <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            No hay integraciones de correo configuradas.
          </div>
        )}
      </div>
    </section>
  )
}
