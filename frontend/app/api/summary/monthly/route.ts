import { proxyGet } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyGet('/summary/monthly', { errorMessage: 'Failed to fetch monthly summary' })
}
