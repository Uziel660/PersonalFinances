import { NextResponse } from 'next/server'

/**
 * Helpers compartidos por las rutas de `app/api`, que solo hacen de proxy
 * hacia el backend Express.
 *
 * Antes cada ruta reemplazaba el error del backend por un texto genérico
 * ("Failed to fetch ..."), así que el usuario nunca veía el motivo real.
 */

/** Devuelve el `{ error }` del backend, o el texto de reserva si no lo hay. */
export async function readBackendError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null)
  const detail =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : null
  return detail ?? fallback
}

/**
 * El backend no respondió (está caído, DNS, timeout...). Se registra en el
 * servidor y se devuelve 502 para distinguirlo de un error de la propia ruta.
 */
export function proxyError(err: unknown): NextResponse {
  const detail = err instanceof Error ? err.message : String(err)
  console.error('[api-proxy] Fallo al comunicarse con el backend:', err)
  return NextResponse.json(
    { error: `No se pudo comunicar con el backend: ${detail}` },
    { status: 502 }
  )
}
