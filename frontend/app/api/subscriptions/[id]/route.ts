import { proxyMutation } from '@/lib/proxy'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('PUT', `/subscriptions/${id}`, {
    body: await request.json(),
    errorMessage: 'Failed to update subscription',
  })
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('DELETE', `/subscriptions/${id}`, { errorMessage: 'Failed to delete subscription' })
}
