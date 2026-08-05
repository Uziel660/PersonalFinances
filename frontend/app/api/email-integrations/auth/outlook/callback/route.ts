import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/email-integrations/auth/outlook/callback
 * Proxies Microsoft OAuth callback to Express backend.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const code = searchParams.get('code')
    const state = searchParams.get('state')

    if (!code || !state) {
      return NextResponse.json({ error: 'Missing code or state' }, { status: 400 })
    }

    const backendUrl = `${API_URL}/email-integrations/auth/outlook/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`
    const res = await fetch(backendUrl, {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    const html = await res.text()

    return new NextResponse(html, {
      status: res.status,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
