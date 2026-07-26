import { NextResponse } from 'next/server'
import { proxyGet, proxyMutation, searchParamsOf } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return proxyGet('/transactions', {
    searchParams: searchParamsOf(request),
    errorMessage: 'Failed to fetch transactions',
  })
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { description, amount_decimal, type, category_id, tags, date } = body

    if (
      typeof description !== 'string' ||
      description.trim().length === 0 ||
      typeof amount_decimal !== 'number' ||
      !Number.isFinite(amount_decimal) ||
      amount_decimal <= 0 ||
      (type !== 'income' && type !== 'expense') ||
      typeof category_id !== 'number' ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      return NextResponse.json({ error: 'Datos de transacción inválidos' }, { status: 400 })
    }

    return await proxyMutation('POST', '/transactions', {
      body: {
        description: description.trim() || null,
        amount: amount_decimal,
        type,
        category_id,
        tags: tags?.trim() || null,
        date,
      },
      errorMessage: 'Failed to save transaction',
      successStatus: 201,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
