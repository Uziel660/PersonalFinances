import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const res = await backendFetch(`${API_URL}/summary/monthly`, { cache: 'no-store' })
    if (!res.ok) {
      return NextResponse.json({ error: 'Failed to fetch monthly summary' }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
