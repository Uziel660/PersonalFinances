import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = await request.json()
    const { id } = await params
    const res = await backendFetch(`${API_URL}/subscriptions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    
    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Failed to update subscription' }, { status: res.status })
    }
    
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const res = await backendFetch(`${API_URL}/subscriptions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Failed to delete subscription' }, { status: res.status })
    }
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
