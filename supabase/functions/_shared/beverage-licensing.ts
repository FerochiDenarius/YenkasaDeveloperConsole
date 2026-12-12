import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(v => v.toString(16).padStart(2, '0')).join('');

// Read-only identity verification. Licensing remains a separate authority.
export async function verifyInstallation(request: Request, payload: unknown) {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
  const match = /^Bearer ([a-f0-9-]{73})$/.exec(request.headers.get('authorization') || '');
  const requestedId = (payload as { installation_id?: unknown } | null)?.installation_id;
  if (!match || typeof requestedId !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(requestedId))
    return reply({ error: 'unauthorized' }, 401);
  const { data: credential, error } = await supabase.from('registration_credentials')
    .select('installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(match[1])).maybeSingle();
  if (error) return reply({ error: 'verification unavailable' }, 503);
  if (!credential || credential.revoked_at || (credential.expires_at && !(Date.parse(credential.expires_at) > Date.now())))
    return reply({ error: 'unauthorized' }, 401);
  const limit = await supabase.rpc('consume_telemetry_rate_limit', {
    p_key: 'licensing-verification:' + credential.installation_id, p_limit: 30, p_window_seconds: 60
  });
  if (limit.error) return reply({ error: 'verification unavailable' }, 503);
  if (limit.data !== true) return reply({ error: 'rate limited' }, 429);
  const installation = await supabase.from('registered_installations')
    .select('id,installation_key,application_id,company_id,branch_id,archived_at,activation_status').eq('id', credential.installation_id).maybeSingle();
  if (installation.error) return reply({ error: 'verification unavailable' }, 503);
  const identity = installation.data;
  if (!identity || identity.installation_key !== requestedId || !identity.company_id || identity.archived_at ||
      !['ACTIVE', 'ACTIVATED', 'UNKNOWN'].includes(identity.activation_status))
    return reply({ error: 'unauthorized' }, 401);
  const application = await supabase.from('applications').select('application_key,is_active').eq('id', identity.application_id).maybeSingle();
  if (application.error) return reply({ error: 'verification unavailable' }, 503);
  if (!application.data?.is_active || application.data.application_key !== 'yenkasa-business-suite')
    return reply({ error: 'unauthorized' }, 401);

  // The enrollment record distinguishes genuine headquarters installations
  // from branch installations whose foreign key became null.
  const [enrollment, company] = await Promise.all([
    supabase.from('registration_events').select('source_company_id,source_branch_id,payload')
      .eq('installation_id', identity.id).eq('company_id', identity.company_id)
      .eq('application_id', identity.application_id).eq('event_type', 'ENROLLMENT')
      .order('received_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('registered_companies').select('industry,company_name').eq('id', identity.company_id).maybeSingle(),
  ]);
  if (enrollment.error || company.error) return reply({ error: 'verification unavailable' }, 503);
  const registered = enrollment.data;
  if (!registered?.source_company_id || company.data?.industry !== 'BEVERAGE_WATER_MANUFACTURING' ||
      registered.payload?.company?.industry !== 'BEVERAGE_WATER_MANUFACTURING' ||
      (identity.activation_status === 'UNKNOWN' && registered.payload?.installation?.activation_status !== 'ACTIVE'))
    return reply({ error: 'unauthorized' }, 401);
  const membership = await supabase.from('company_applications').select('id')
    .eq('company_id', identity.company_id).eq('application_id', identity.application_id)
    .eq('source_company_id', registered.source_company_id).eq('status', 'ACTIVE').maybeSingle();
  if (membership.error) return reply({ error: 'verification unavailable' }, 503);
  if (!membership.data || Boolean(identity.branch_id) !== Boolean(registered.source_branch_id))
    return reply({ error: 'unauthorized' }, 401);
  let branchName = null;
  if (identity.branch_id) {
    const branch = await supabase.from('registered_branches').select('branch_name').eq('id', identity.branch_id)
      .eq('company_id', identity.company_id).eq('branch_key', registered.source_branch_id).maybeSingle();
    if (branch.error) return reply({ error: 'verification unavailable' }, 503);
    if (!branch.data) return reply({ error: 'unauthorized' }, 401);
    branchName = branch.data.branch_name;
  }
  return reply({ installation_id: identity.installation_key, central_installation_id: identity.id,
    central_company_id: identity.company_id, central_branch_id: identity.branch_id,
    source_company_id: registered.source_company_id, source_branch_id: registered.source_branch_id,
    company_name: company.data.company_name, branch_name: branchName,
    scope: identity.branch_id ? 'BRANCH' : 'HEADQUARTERS',
    product_code: 'beverage-water-manufacturing', application_key: application.data.application_key });
}

