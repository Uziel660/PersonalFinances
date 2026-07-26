import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export async function POST() {
  try {
    const res = await backendFetch(`${API_URL}/subscriptions/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
    
    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Failed to process subscriptions' }, { status: res.status })
    }
    
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
