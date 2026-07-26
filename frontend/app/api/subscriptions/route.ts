import { proxyGet, proxyMutation } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyGet('/subscriptions', { errorMessage: 'Failed to fetch subscriptions' })
}

export async function POST(request: Request) {
  return proxyMutation('POST', '/subscriptions', {
    body: await request.json(),
    errorMessage: 'Failed to create subscription',
    successStatus: 201,
  })
}
