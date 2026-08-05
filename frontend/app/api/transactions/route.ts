import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const backendUrl = new URL(`${API_URL}/transactions`)
  searchParams.forEach((value, key) => {
    backendUrl.searchParams.append(key, value)
  })

  try {
    const res = await fetch(backendUrl.toString(), {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      return NextResponse.json({ error: 'Failed to fetch transactions' }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { description, amount_decimal, type, category_id, tags, date, card_id } = body

    if (
      typeof description !== 'string' ||
      description.trim().length === 0 ||
      typeof amount_decimal !== 'number' ||
      !Number.isFinite(amount_decimal) ||
      amount_decimal <= 0 ||
      (type !== 'income' && type !== 'expense') ||
      typeof category_id !== 'number' ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      return NextResponse.json({ error: 'Datos de transacción inválidos' }, { status: 400 })
    }

    const res = await fetch(`${API_URL}/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...forwardAuthHeaders(request) },
      body: JSON.stringify({
        description: description?.trim() || null,
        amount: amount_decimal,
        type,
        category_id,
        tags: tags?.trim() || null,
        date,
        card_id: card_id ?? null,
      }),
    })

    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json(
        { error: errorBody?.error || 'Failed to save transaction' },
        { status: res.status }
      )
    }

    const data = await res.json()
    return NextResponse.json(data, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
