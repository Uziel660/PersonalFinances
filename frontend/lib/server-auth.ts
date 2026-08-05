/**
 * server-auth.ts
 * -----------------------------------------------------------------------
 * Helper para las rutas API internas de Next.js (`app/api/**\/route.ts`),
 * que actúan como BFF/proxy hacia el backend real de Finanzas (puerto
 * 3001). Estas rutas corren en el servidor, así que no tienen acceso al
 * `localStorage` del navegador: el frontend (componentes cliente) les
 * manda el JWT en el header `Authorization` de cada `fetch('/api/...')`,
 * y esta función simplemente lo reenvía tal cual al backend real, que es
 * quien valida la firma y filtra por `user_id` (ver Checkpoint 5).
 * -----------------------------------------------------------------------
 */
export function forwardAuthHeaders(request: Request): Record<string, string> {
  const headers: Record<string, string> = {}
  const auth = request.headers.get('authorization')
  if (auth) headers['Authorization'] = auth

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (host) headers['x-forwarded-host'] = host

  const proto = request.headers.get('x-forwarded-proto')
  if (proto) headers['x-forwarded-proto'] = proto

  return headers
}
