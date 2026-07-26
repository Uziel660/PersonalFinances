import { proxyMutation } from '@/lib/proxy'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('PUT', `/categories/${id}`, {
    body: await request.json(),
    errorMessage: 'Failed to update category',
  })
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyMutation('DELETE', `/categories/${id}`, { errorMessage: 'Failed to delete category' })
}
