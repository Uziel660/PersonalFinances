import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const res = await fetch(`${API_URL}/goals`, { cache: 'no-store' })
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to fetch goals') }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const res = await fetch(`${API_URL}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to create goal') }, { status: res.status })
    }

    const data = await res.json()
    
    return NextResponse.json(data, { status: 201 })
  } catch (err) {
    return proxyError(err)
  }
}
