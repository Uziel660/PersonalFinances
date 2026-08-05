/**
 * Configuración centralizada del frontend.
 * Fuente única de verdad para la URL del backend.
 * Si el puerto o host cambia, solo hay que editar este archivo.
 */
export const API_URL = (() => {
  // En el navegador, usar ruta relativa para que el rewrite de Next.js redirija al backend
  if (typeof window !== 'undefined') {
    return '/api'
  }
  // En el servidor (API routes de Next.js), usar URL absoluta al backend Express
  if (process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_API_URL.startsWith('http')) {
    return process.env.NEXT_PUBLIC_API_URL
  }
  if (process.env.BACKEND_API_URL) return process.env.BACKEND_API_URL
  return 'http://localhost:3001/api'
})()


