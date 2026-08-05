import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/email-integrations/auth/outlook
 * Proxies to Express backend to initiate OAuth2 flow with Microsoft.
 */
export async function GET(request: Request) {
  try {
    const res = await fetch(`${API_URL}/email-integrations/auth/outlook`, {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })

    const data = await res.json().catch(() => null)
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error || 'Error al iniciar autorización con Microsoft' },
        { status: res.status }
      )
    }
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
