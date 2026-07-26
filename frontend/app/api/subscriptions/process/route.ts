import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export async function POST() {
  try {
    const res = await fetch(`${API_URL}/subscriptions/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
    
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to process subscriptions') }, { status: res.status })
    }

    const data = await res.json()
    
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}
