import { proxyMutation } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function POST() {
  return proxyMutation('POST', '/backup/run', { errorMessage: 'Failed to run backup' })
}
