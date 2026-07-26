import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = await request.json()
    const { id } = await params
    const res = await fetch(`${API_URL}/goals/${id}/contribute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to contribute to goal') }, { status: res.status })
    }

    const data = await res.json()
    
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}
