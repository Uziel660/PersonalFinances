import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const res = await fetch(`${API_URL}/bank-cards`, {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json(
        { error: errorBody?.error || 'Error al obtener tarjetas' },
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
    const { bank_name, last_4_digits, card_type, initial_balance, product_name, currency, credit_limit, brand } = body

    if (!bank_name || !last_4_digits) {
      return NextResponse.json(
        { error: 'Los campos bank_name y last_4_digits son obligatorios.' },
        { status: 400 }
      )
    }

    const res = await fetch(`${API_URL}/bank-cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...forwardAuthHeaders(request) },
      body: JSON.stringify({
        bank_name,
        last_4_digits,
        card_type,
        initial_balance: initial_balance ?? 0,
        product_name,
        currency,
        credit_limit,
        brand,
      }),
    })

    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Error al guardar tarjeta' }, { status: res.status })
    }
    return NextResponse.json(data, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
