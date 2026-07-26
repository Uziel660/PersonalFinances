import { NextResponse } from 'next/server'
import { proxyGet, proxyMutation } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyGet('/categories', { errorMessage: 'Failed to fetch categories' })
}

export async function POST(request: Request) {
  try {
    const { name, type, icon } = await request.json()

    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      (type !== 'income' && type !== 'expense')
    ) {
      return NextResponse.json({ error: 'Datos de categoría inválidos' }, { status: 400 })
    }

    return await proxyMutation('POST', '/categories', {
      body: { name: name.trim(), type, icon: icon || 'Tag' },
      errorMessage: 'Failed to save category',
      successStatus: 201,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
