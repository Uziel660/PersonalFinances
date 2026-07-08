'use client'

import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'

/**
 * Providers del lado del cliente.
 * Envuelve toda la app con configuración global de SWR para:
 * - No re-fetch al volver al tab del navegador (revalidateOnFocus: false)
 * - Colapsar peticiones duplicadas en ventana de 4 segundos
 * - Limitar reintentos de error a 2 (en vez de infinitos)
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        revalidateOnFocus: false,
        dedupingInterval: 4000,
        errorRetryCount: 2,
      }}
    >
      {children}
    </SWRConfig>
  )
}
