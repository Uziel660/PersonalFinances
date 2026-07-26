import { NextResponse } from 'next/server'
import { proxyGet, searchParamsOf } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const searchParams = searchParamsOf(request)

  if (!searchParams.get('start') || !searchParams.get('end')) {
    return NextResponse.json({ error: 'start and end are required' }, { status: 400 })
  }

  return proxyGet('/summary/range', {
    searchParams,
    errorMessage: 'Failed to fetch range summary',
  })
}
