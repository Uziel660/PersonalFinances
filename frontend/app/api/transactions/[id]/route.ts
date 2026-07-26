import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const res = await backendFetch(`${API_URL}/transactions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      cache: 'no-store'
    })

    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json(
        { error: errorBody?.error || 'Failed to delete transaction' },
        { status: res.status }
      )
    }

    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const res = await backendFetch(`${API_URL}/transactions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json(
        { error: errorBody?.error || 'Failed to update transaction' },
        { status: res.status }
      )
    }

    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
