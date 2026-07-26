import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function POST() {
  try {
    const res = await backendFetch(`${API_URL}/backup/run`, { method: 'POST', cache: 'no-store' })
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
