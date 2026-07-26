import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const backendUrl = new URL(`${API_URL}/transactions/export`)
  searchParams.forEach((value, key) => {
    backendUrl.searchParams.append(key, value)
  })

  try {
    const res = await fetch(backendUrl.toString(), { cache: 'no-store' })
    if (!res.ok) {
      // El detalle del backend se perdía por completo con el texto fijo.
      const detail = await res.text().catch(() => '')
      return new NextResponse(detail || 'Failed to export', { status: res.status })
    }
    
    // Proxy the CSV content and headers directly
    const text = await res.text()
    const headers = new Headers()
    headers.set('Content-Type', 'text/csv')
    headers.set('Content-Disposition', 'attachment; filename="transacciones.csv"')
    
    return new NextResponse(text, { status: 200, headers })
  } catch (err) {
    console.error('[api-proxy] Fallo al exportar transacciones:', err)
    return new NextResponse(err instanceof Error ? err.message : 'Error inesperado', { status: 502 })
  }
}
