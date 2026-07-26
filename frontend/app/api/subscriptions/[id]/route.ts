import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = await request.json()
    const { id } = await params
    const res = await fetch(`${API_URL}/subscriptions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to update subscription') }, { status: res.status })
    }

    const data = await res.json()
    
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const res = await fetch(`${API_URL}/subscriptions/${id}`, {
      method: 'DELETE',
    })
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to delete subscription') }, { status: res.status })
    }

    const data = await res.json()
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}
