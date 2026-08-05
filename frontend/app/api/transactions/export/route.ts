import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { forwardAuthHeaders } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const backendUrl = new URL(`${API_URL}/transactions/export`)
  searchParams.forEach((value, key) => {
    backendUrl.searchParams.append(key, value)
  })

  try {
    const res = await fetch(backendUrl.toString(), {
      cache: 'no-store',
      headers: { ...forwardAuthHeaders(request) },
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
