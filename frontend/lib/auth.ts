/**
 * auth.ts (Finanzas)
 * -----------------------------------------------------------------------
 * Lado receptor del SSO (Paso 6 de implementation_plan_v2.md).
 * El Dashboard abre esta app con `?token=<JWT>` en la URL. Esta app debe:
 *  1. Leer ese token al cargar y guardarlo en su propio localStorage.
 *  2. Limpiar el parámetro `token` de la URL (no dejarlo en el historial).
 *  3. Si no hay token (ni en la URL ni ya guardado), redirigir al login
 *     centralizado del Dashboard.
 *  4. Adjuntar `Authorization: Bearer <token>` en cada llamada a su API.
 * -----------------------------------------------------------------------
 */

const TOKEN_KEY = 'apphub_auth_token'

// URL del frontend del Dashboard (emisor del login/SSO). Configurable por
// entorno; desde el Checkpoint 7 (Paso 0 completo) usa el hostname HTTPS
// de Tailscale en vez de la IP.
const DASHBOARD_URL = (() => {
  if (process.env.NEXT_PUBLIC_DASHBOARD_URL) return process.env.NEXT_PUBLIC_DASHBOARD_URL
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:3005`
  }
  return 'http://localhost:3005'
})()

function getBaseDomain(hostname: string) {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return ''
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) return ''
  if (hostname.includes('.ts.net')) return hostname
  const parts = hostname.split('.')
  if (parts.length >= 2) {
    return '.' + parts.slice(-2).join('.')
  }
  return hostname
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const nameEQ = name + '='
  const ca = document.cookie.split(';')
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i]
    while (c.charAt(0) === ' ') c = c.substring(1, c.length)
    if (c.indexOf(nameEQ) === 0) return decodeURIComponent(c.substring(nameEQ.length, c.length))
  }
  return null
}

function setCookie(name: string, value: string, days = 30) {
  if (typeof document === 'undefined') return
  const date = new Date()
  date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000)
  const expires = '; expires=' + date.toUTCString()
  const base = getBaseDomain(window.location.hostname)
  const domain = base ? `domain=${base}; ` : ''
  document.cookie = `${name}=${encodeURIComponent(value || '')}${expires}; ${domain}path=/; SameSite=Lax`
}

function deleteCookie(name: string) {
  if (typeof document === 'undefined') return
  const host = window.location.hostname;
  const base = getBaseDomain(host);
  const domains = [
    '',
    ...(base ? [`domain=${base}; `, `domain=${base.replace(/^\./, '')}; `] : []),
    `domain=${host}; `
  ];
  domains.forEach(d => {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; ${d}path=/; SameSite=Lax`;
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; ${d}path=/`;
  });
}

export function getDashboardUrl(): string {
  if (process.env.NEXT_PUBLIC_DASHBOARD_URL) return process.env.NEXT_PUBLIC_DASHBOARD_URL
  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    const proto = window.location.protocol

    if (host === 'localhost' || host === '127.0.0.1' || /^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      return `${proto}//${host}:3005`
    }

    if (host.includes('.ts.net')) {
      return `${proto}//${host}:3005`
    }

    if (host.includes('merith.me')) {
      return `${proto}//www.merith.me`
    }

    const parts = host.split('.')
    if (parts.length >= 2) {
      const baseDomain = parts.slice(-2).join('.')
      return `${proto}//www.${baseDomain}`
    }

    return `${proto}//${host}`
  }
  return 'http://localhost:3005'
}

export function redirectToLogin() {
  if (typeof window === 'undefined') return
  const dashUrl = getDashboardUrl()
  const currentUrl = window.location.href
  
  if (currentUrl.includes('/login')) return

  const loginBase = dashUrl.endsWith('/login') ? dashUrl : `${dashUrl}/login`
  const target = `${loginBase}?redirect=${encodeURIComponent(currentUrl)}`
  window.location.href = target
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null
  const token = getCookie(TOKEN_KEY) || getCookie('auth_token')
  if (!token) {
    window.localStorage.removeItem(TOKEN_KEY)
    window.localStorage.removeItem('auth_token')
    return null
  }
  return token
}

function setToken(token: string) {
  setCookie(TOKEN_KEY, token)
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_KEY, token)
  }
}

export function clearToken() {
  deleteCookie(TOKEN_KEY)
  deleteCookie('auth_token')
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(TOKEN_KEY)
    window.localStorage.removeItem('auth_token')
  }
}

/**
 * Captura el token de la URL si viene presente (`?token=...`), lo persiste
 * en localStorage y limpia la URL para que no quede en el historial del
 * navegador. Devuelve el token vigente (de la URL o ya guardado), o null.
 */
export function bootstrapToken(): string | null {
  if (typeof window === 'undefined') return null

  // 1. Intentar obtener el token desde window.name (transferencia privada de SSO sin token en la URL)
  try {
    if (window.name && window.name.includes('apphubToken')) {
      const data = JSON.parse(window.name)
      if (data.apphubToken) {
        setToken(data.apphubToken)
        window.name = '' // Limpiar tras leerlo
        return data.apphubToken
      }
    }
  } catch {
    // ignore
  }

  // 2. Fallback de compatibilidad con ?token= en la URL (se limpia inmediatamente)
  const params = new URLSearchParams(window.location.search)
  const urlToken = params.get('token')

  if (urlToken) {
    setToken(urlToken)
    params.delete('token')
    const query = params.toString()
    const cleanUrl =
      window.location.pathname + (query ? `?${query}` : '') + window.location.hash
    window.history.replaceState({}, '', cleanUrl)
    return urlToken
  }

  return getToken()
}

/** Redirige al login centralizado del Dashboard. */

/** Cabeceras de autenticación listas para spread en un `fetch`. */
export function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Ante una respuesta 401 (token ausente/expirado/inválido), limpia la
 * sesión local y manda al usuario de vuelta al login del Dashboard.
 */
export function handleUnauthorized() {
  clearToken()
  redirectToLogin()
}
