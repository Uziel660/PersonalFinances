import { proxyGet } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyGet('/backup/status', { errorMessage: 'Failed to fetch backup status' })
}
