/**
 * Configuración centralizada del frontend.
 * Fuente única de verdad para la URL del backend.
 * Si el puerto o host cambia, solo hay que editar este archivo.
 */
export const API_URL = process.env.BACKEND_API_URL || 'http://localhost:3000/api'

/**
 * Token compartido opcional con el backend (variable API_TOKEN allí).
 * Solo se lee en el servidor: las rutas de `app/api` son Route Handlers, así
 * que el token nunca se envía al navegador.
 */
const BACKEND_API_TOKEN = process.env.BACKEND_API_TOKEN

/** `fetch` al backend que adjunta el token compartido cuando está configurado. */
export function backendFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (BACKEND_API_TOKEN) {
    headers.set('x-api-token', BACKEND_API_TOKEN)
  }
  return fetch(url, { ...init, headers })
}
