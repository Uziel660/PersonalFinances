import { proxyGet, searchParamsOf } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return proxyGet('/summary/categories', {
    searchParams: searchParamsOf(request),
    errorMessage: 'Failed to fetch category summary',
  })
}
