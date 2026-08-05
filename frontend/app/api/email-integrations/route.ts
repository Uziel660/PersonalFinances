import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const res = await fetch(`${API_URL}/email-integrations`, {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json(
        { error: errorBody?.error || 'Error al obtener integraciones' },
        { status: res.status }
      )
    }
    return NextResponse.json(await res.json())
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { provider, email_address } = body

    if (!provider || !email_address) {
      return NextResponse.json(
        { error: 'Los campos provider y email_address son obligatorios.' },
        { status: 400 }
      )
    }

    const res = await fetch(`${API_URL}/email-integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...forwardAuthHeaders(request) },
      body: JSON.stringify({ provider, email_address }),
    })

    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Error al guardar integración' }, { status: res.status })
    }
    return NextResponse.json(data, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
