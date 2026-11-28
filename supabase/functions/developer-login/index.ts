import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
};

const genericError = () => new Response(JSON.stringify({ error: 'Invalid developer credentials.' }), { status: 401, headers: corsHeaders });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed.' }), { status: 405, headers: corsHeaders });

  try {
    const body = await request.json() as { identifier?: string; password?: string };
    const identifier = body.identifier?.trim() ?? '';
    const password = body.password ?? '';
    if (!identifier || password.length < 1 || identifier.length > 254 || password.length > 1024) return genericError();

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey;
    if (!supabaseUrl || !serviceRoleKey || !publicKey) return new Response(JSON.stringify({ error: 'Developer authentication is not configured.' }), { status: 503, headers: corsHeaders });

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const authClient = createClient(supabaseUrl, publicKey, { auth: { autoRefreshToken: false, persistSession: false } });
    let email = identifier;

    if (!identifier.includes('@')) {
      let { data: profile, error: profileError } = await admin
        .from('developer_profiles')
        .select('id, is_active')
        .ilike('username', identifier)
        .maybeSingle();
      if (!profile && !profileError) {
        const fallback = await admin
          .from('developer_profiles')
          .select('id, is_active')
          .ilike('display_name', identifier)
          .maybeSingle();
        profile = fallback.data;
        profileError = fallback.error;
      }
      if (profileError || !profile?.is_active) return genericError();
      const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
      if (authUserError || !authUser.user?.email) return genericError();
      email = authUser.user.email;
    }

    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) return genericError();

    const { data: profile, error: profileError } = await admin
      .from('developer_profiles')
      .select('id, display_name, username, is_active')
      .eq('id', data.user.id)
      .maybeSingle();
    if (profileError || !profile?.is_active) return genericError();

    return new Response(JSON.stringify({
      session: data.session,
      user: { id: data.user.id, email: data.user.email, displayName: profile.display_name, username: profile.username },
    }), { status: 200, headers: corsHeaders });
  } catch {
    return genericError();
  }
});
