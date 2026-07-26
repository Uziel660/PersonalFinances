import { proxyMutation } from '@/lib/proxy'

export async function POST() {
  return proxyMutation('POST', '/subscriptions/process', {
    errorMessage: 'Failed to process subscriptions',
  })
}
