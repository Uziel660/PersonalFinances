import { proxyMutation } from '@/lib/proxy'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('POST', `/goals/${id}/contribute`, {
    body: await request.json(),
    errorMessage: 'Failed to contribute to goal',
  })
}
