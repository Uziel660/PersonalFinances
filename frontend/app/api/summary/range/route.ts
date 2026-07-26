import { NextResponse } from 'next/server'
import { API_URL, backendFetch } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const start = searchParams.get('start')
    const end = searchParams.get('end')
    
    if (!start || !end) {
      return NextResponse.json({ error: 'start and end are required' }, { status: 400 })
    }

    const backendUrl = new URL(`${API_URL}/summary/range`)
    backendUrl.searchParams.set('start', start)
    backendUrl.searchParams.set('end', end)

    const res = await backendFetch(backendUrl.toString(), { cache: 'no-store' })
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
