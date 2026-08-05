'use client'

import { useEffect, useState } from 'react'
import { bootstrapToken, redirectToLogin } from '@/lib/auth'

/**
 * AuthGuard (Finanzas)
 * -----------------------------------------------------------------------
 * Envuelve el contenido de la app. Al montar, captura el token SSO de la
 * URL (si viene del Dashboard) o usa el ya guardado en localStorage. Si no
 * hay ninguno, redirige al login centralizado del Dashboard.
 *
 * No valida el token contra el backend aquí (eso ya lo hace cada llamada
 * a la API vía `authHeaders()`; un 401 en cualquier request dispara
 * `handleUnauthorized()` desde `lib/notes-api.ts`).
 * -----------------------------------------------------------------------
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'ok'>('checking')

  useEffect(() => {
    const check = () => {
      const token = bootstrapToken()
      if (!token) {
        redirectToLogin()
      } else {
        setStatus('ok')
      }
    }

    check()

    window.addEventListener('focus', check)
    const interval = setInterval(check, 2000)
    
    const bc = new BroadcastChannel('apphub_auth')
    bc.onmessage = (event) => {
      if (event.data === 'logout') {
        redirectToLogin()
      }
    }

    return () => {
      window.removeEventListener('focus', check)
      clearInterval(interval)
      bc.close()
    }
  }, [])

  if (status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div
          className="size-6 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent"
          aria-hidden
        />
      </div>
    )
  }

  return <>{children}</>
}
