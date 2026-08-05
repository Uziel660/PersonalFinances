import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const backendUrl = new URL(`${API_URL}/summary/categories`)
  searchParams.forEach((value, key) => {
    backendUrl.searchParams.append(key, value)
  })

  try {
    const res = await fetch(backendUrl.toString(), {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
    })
    if (!res.ok) {
      return NextResponse.json({ error: 'Failed to fetch category summary' }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
