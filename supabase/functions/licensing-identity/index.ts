import { verifyInstallation } from '../_shared/beverage-licensing.ts';

Deno.serve(async request => {
  const headers = { 'cache-control': 'no-store' };
  if (request.method !== 'POST') return Response.json({ error: 'method not allowed' }, { status: 405, headers });
  if (Number(request.headers.get('content-length') ?? 0) > 1024)
    return Response.json({ error: 'payload too large' }, { status: 413, headers });
  try {
    const payload = await request.json();
    return await verifyInstallation(request, payload);
  } catch {
    return Response.json({ error: 'invalid request' }, { status: 400, headers });
  }
});
