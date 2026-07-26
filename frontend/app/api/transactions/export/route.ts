import { NextResponse } from 'next/server'
import { backendUrl, searchParamsOf } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const res = await fetch(backendUrl('/transactions/export', searchParamsOf(request)), {
      cache: 'no-store',
    })
    if (!res.ok) {
      return new NextResponse('Failed to export', { status: res.status })
    }

    // Proxy the CSV content and headers directly
    const text = await res.text()
    const headers = new Headers()
    headers.set('Content-Type', 'text/csv')
    headers.set('Content-Disposition', 'attachment; filename="transacciones.csv"')

    return new NextResponse(text, { status: 200, headers })
  } catch (err: any) {
    return new NextResponse(err.message, { status: 500 })
  }
}
