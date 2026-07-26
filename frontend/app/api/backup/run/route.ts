import { NextResponse } from 'next/server'
import { API_URL } from '@/lib/config'
import { proxyError, readBackendError } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function POST() {
  try {
    const res = await fetch(`${API_URL}/backup/run`, { method: 'POST', cache: 'no-store' })
    if (!res.ok) {
      return NextResponse.json({ error: await readBackendError(res, 'Failed to run backup') }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json(data)
  } catch (err) {
    return proxyError(err)
  }
}
