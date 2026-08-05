import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const start = searchParams.get('start')
    const end = searchParams.get('end')

    if (!start || !end) {
      return NextResponse.json({ error: 'start and end are required' }, { status: 400 })
    }

    const res = await fetch(`${API_URL}/summary/range?start=${start}&end=${end}`, {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      const errorBody = await res.json().catch(() => null)
      return NextResponse.json({ error: errorBody?.error || 'Failed to fetch range summary' }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
