/**
 * Configuración centralizada del frontend.
 * Fuente única de verdad para la URL del backend.
 * Si el puerto o host cambia, solo hay que editar este archivo.
 */
export const API_URL = process.env.BACKEND_API_URL || 'http://localhost:3000/api'
