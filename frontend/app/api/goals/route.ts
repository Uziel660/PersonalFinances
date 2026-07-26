import { proxyGet, proxyMutation } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET() {
  return proxyGet('/goals', { errorMessage: 'Failed to fetch goals' })
}

export async function POST(request: Request) {
  return proxyMutation('POST', '/goals', {
    body: await request.json(),
    errorMessage: 'Failed to create goal',
    successStatus: 201,
  })
}
