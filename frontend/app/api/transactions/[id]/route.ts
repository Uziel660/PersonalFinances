import { proxyMutation } from '@/lib/proxy'

export const dynamic = 'force-dynamic'

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('DELETE', `/transactions/${id}`, {
    errorMessage: 'Failed to delete transaction',
  })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('PUT', `/transactions/${id}`, {
    body: await request.json(),
    errorMessage: 'Failed to update transaction',
  })
}
