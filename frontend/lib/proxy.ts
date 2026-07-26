/**
 * Helpers compartidos para los route handlers de `app/api/*`.
 *
 * Todas esas rutas hacen lo mismo: reenviar la petición al backend Express,
 * traducir un fallo a `{ error }` con el status del backend y capturar
 * excepciones de red como 500. Aquí vive esa lógica una sola vez.
 */
import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'

type ProxyOptions = {
  /** Mensaje usado cuando el backend no devuelve un `error` propio. */
  errorMessage: string
  /** Status devuelto en la respuesta exitosa (201 al crear recursos). */
  successStatus?: number
}

/** URL absoluta del backend para `path`, con el query string reenviado. */
export function backendUrl(path: string, searchParams?: URLSearchParams): string {
  const url = new URL(`${API_URL}${path}`)
  searchParams?.forEach((value, key) => {
    url.searchParams.append(key, value)
  })
  return url.toString()
}

/** Copia el query string entrante para reenviarlo tal cual al backend. */
export function searchParamsOf(request: Request): URLSearchParams {
  return new URL(request.url).searchParams
}

async function respond(res: Response, { errorMessage, successStatus }: ProxyOptions) {
  if (!res.ok) {
    const errorBody = await res.json().catch(() => null)
    return NextResponse.json(
      { error: errorBody?.error || errorMessage },
      { status: res.status }
    )
  }

  const data = await res.json()
  return NextResponse.json(data, successStatus ? { status: successStatus } : undefined)
}

async function proxy(path: string, init: RequestInit, options: ProxyOptions & { searchParams?: URLSearchParams }) {
  try {
    const res = await fetch(backendUrl(path, options.searchParams), { cache: 'no-store', ...init })
    return await respond(res, options)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

/** GET al backend, opcionalmente reenviando el query string recibido. */
export function proxyGet(
  path: string,
  options: ProxyOptions & { searchParams?: URLSearchParams }
) {
  return proxy(path, { method: 'GET' }, options)
}

/** POST/PUT/DELETE al backend, serializando `body` como JSON si se pasa. */
export function proxyMutation(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: ProxyOptions & { body?: unknown }
) {
  const init: RequestInit = { method }
  if (options.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(options.body)
  }
  return proxy(path, init, options)
}
