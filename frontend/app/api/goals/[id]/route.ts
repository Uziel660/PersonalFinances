import { proxyMutation } from '@/lib/proxy'

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('DELETE', `/goals/${id}`, { errorMessage: 'Failed to delete goal' })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('PUT', `/goals/${id}`, {
    body: await request.json(),
    errorMessage: 'Failed to update goal',
  })
}
