'use client'

import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { AuthGuard } from '@/components/auth-guard'
import { ToastProvider } from '@/components/toast'

/**
 * Providers del lado del cliente.
 * Envuelve toda la app con configuración global de SWR para:
 * - No re-fetch al volver al tab del navegador (revalidateOnFocus: false)
 * - Colapsar peticiones duplicadas en ventana de 4 segundos
 * - Limitar reintentos de error a 2 (en vez de infinitos)
 *
 * También envuelve todo en `AuthGuard` (Paso 6 de implementation_plan_v2.md):
 * captura el `?token=` que manda el Dashboard vía SSO, o redirige al login
 * central si no hay sesión.
 *
 * `ToastProvider` ofrece el hook `useToast()` para notificaciones efímeras.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <SWRConfig
        value={{
          revalidateOnFocus: false,
          dedupingInterval: 4000,
          errorRetryCount: 2,
        }}
      >
        <ToastProvider>
          {children}
        </ToastProvider>
      </SWRConfig>
    </AuthGuard>
  )
}
