/**
 * Helpers de peticiones desde el cliente hacia los route handlers de Next.
 *
 * Todos los componentes repetían el mismo bloque: fetch con headers JSON,
 * leer `{ error }` del cuerpo si la respuesta falla y lanzar un Error con
 * ese mensaje (o uno de respaldo).
 */

/** Lanza un Error con el `error` devuelto por la API, o `fallbackMessage`. */
async function throwApiError(res: Response, fallbackMessage: string): Promise<never> {
  const body = await res.json().catch(() => null)
  throw new Error(body?.error || fallbackMessage)
}

type MutateOptions = {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Mensaje usado si la API no devuelve uno propio. */
  errorMessage: string
}

/** Envía una mutación JSON y devuelve el cuerpo parseado de la respuesta. */
export async function apiMutate<T = unknown>(
  url: string,
  { method, body, errorMessage }: MutateOptions
): Promise<T> {
  const init: RequestInit = { method }
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }

  const res = await fetch(url, init)
  if (!res.ok) {
    await throwApiError(res, errorMessage)
  }
  return res.json().catch(() => undefined as T)
}

/** Mensaje legible para cualquier valor lanzado dentro de un `catch`. */
export function errorMessageOf(err: unknown, fallbackMessage: string): string {
  return err instanceof Error && err.message ? err.message : fallbackMessage
}
