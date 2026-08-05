import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const res = await fetch(`${API_URL}/backup/run`, {
      method: 'POST',
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json({ error: errorBody?.error || 'Failed to run backup' }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
