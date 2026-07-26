import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const res = await fetch(`${API_URL}/categories`, { cache: 'no-store' })
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to fetch categories') }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { name, type, icon } = body

    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      (type !== 'income' && type !== 'expense')
    ) {
      return NextResponse.json({ error: 'Datos de categoría inválidos' }, { status: 400 })
    }

    const res = await fetch(`${API_URL}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        type,
        icon: icon || 'Tag',
      }),
    })

    if (!res.ok) {
      return NextResponse.json(
        { error: await readBackendError(res, 'Failed to save category') },
        { status: res.status }
      )
    }

    const data = await res.json()
    return NextResponse.json(data, { status: 201 })
  } catch (err) {
    return proxyError(err)
  }
}
