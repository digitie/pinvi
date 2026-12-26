import { handleAdminProxy } from '@/lib/server/admin-auth';

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: Request, context: Context) {
  return handleAdminProxy(request, (await context.params).path);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
