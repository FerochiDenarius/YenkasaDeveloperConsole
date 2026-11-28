import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(v => v.toString(16).padStart(2, '0')).join('');
const randomSecret = () => `${crypto.randomUUID()}-${crypto.randomUUID()}`;
const bodyLimit = 256 * 1024;

async function requestBody(request: Request) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > bodyLimit) throw new Error('payload too large');
  return await request.json();
}

async function appByKey(applicationKey: string) {
  const { data, error } = await supabase.from('applications').select('id,application_key').eq('application_key', applicationKey).eq('is_active', true).single();
  if (error || !data) throw new Error('application is not registered');
  return data;
}

async function enroll(payload: any) {
  if (!payload?.enrollment_token || !payload?.application_key || !payload?.company?.source_company_id || !payload?.company?.company_name || !payload?.installation?.installation_id) return json({ error: 'invalid enrollment payload' }, 400);
  const application = await appByKey(payload.application_key);
  const tokenHash = await sha256(payload.enrollment_token);
  const { data: token } = await supabase.from('enrollment_tokens').select('id,application_id,expires_at,max_uses,used_count,revoked_at').eq('token_hash', tokenHash).eq('application_id', application.id).maybeSingle();
  if (!token || token.revoked_at || new Date(token.expires_at) <= new Date() || token.used_count >= token.max_uses) return json({ error: 'invalid or expired enrollment token' }, 401);
  const { data: companyApp } = await supabase.from('company_applications').select('company_id').eq('application_id', application.id).eq('source_company_id', String(payload.company.source_company_id)).maybeSingle();
  let companyId = companyApp?.company_id;
  if (!companyId) {
    const company = await supabase.from('registered_companies').insert({ application_id: application.id, company_key: `${application.application_key}:${payload.company.source_company_id}`, company_name: payload.company.company_name, industry: payload.company.industry || null, country: payload.company.country || null, contact_email: payload.company.contact_email || null }).select('id').single();
    if (company.error) return json({ error: 'company registration failed' }, 500);
    companyId = company.data.id;
    await supabase.from('company_applications').insert({ company_id: companyId, application_id: application.id, source_company_id: String(payload.company.source_company_id) });
  }
  let branchId: string | null = null;
  if (payload.branch?.source_branch_id) {
    const branch = await supabase.from('registered_branches').upsert({ company_id: companyId, branch_key: String(payload.branch.source_branch_id), branch_name: payload.branch.branch_name || payload.branch.branch_code || 'Branch' }, { onConflict: 'company_id,branch_key' }).select('id').single();
    if (branch.error) return json({ error: 'branch registration failed' }, 500);
    branchId = branch.data.id;
  }
  const installation = await supabase.from('registered_installations').upsert({ installation_key: String(payload.installation.installation_id), application_id: application.id, company_id: companyId, branch_id: branchId, platform: payload.installation.platform || 'unknown', version: payload.application_version || null, device_hostname: payload.installation.hostname || null, operating_system: payload.installation.operating_system || payload.installation.platform || null, operating_system_version: payload.installation.operating_system_version || payload.installation.platform_version || null, system_architecture: payload.installation.architecture || null, last_metadata_at: new Date().toISOString(), last_seen_at: new Date().toISOString() }, { onConflict: 'installation_key' }).select('id').single();
  if (installation.error) return json({ error: 'installation registration failed' }, 500);
  const installationSecret = randomSecret();
  await supabase.from('registration_credentials').insert({ installation_id: installation.data.id, credential_hash: await sha256(installationSecret) });
  await supabase.from('installation_heartbeats').upsert({ installation_id: installation.data.id, last_seen_at: new Date().toISOString(), application_version: payload.application_version || null, platform: payload.installation.platform || null, health_status: 'OK' });
  await supabase.from('installation_heartbeat_history').insert({ installation_id: installation.data.id, received_at: new Date().toISOString(), application_version: payload.application_version || null, platform: payload.installation.platform || null, health_status: 'OK' });
  const auditPayload = { ...payload };
  delete auditPayload.enrollment_token;
  await supabase.from('registration_events').insert({ event_id: crypto.randomUUID(), event_type: 'ENROLLMENT', application_id: application.id, company_id: companyId, branch_id: branchId, installation_id: installation.data.id, source_company_id: String(payload.company.source_company_id), source_branch_id: payload.branch?.source_branch_id ? String(payload.branch.source_branch_id) : null, payload: auditPayload });
  await supabase.from('enrollment_tokens').update({ used_count: token.used_count + 1 }).eq('id', token.id);
  return json({ central_company_id: companyId, central_branch_id: branchId, installation_key: installationSecret });
}

async function telemetry(request: Request, payload: any) {
  const installationKey = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const eventId = String(request.headers.get('x-idempotency-key') || payload?.event_id || '');
  if (!installationKey || !eventId || !payload?.event_type) return json({ error: 'missing authentication or event id' }, 400);
  const { data: credential } = await supabase.from('registration_credentials').select('id,installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(installationKey)).maybeSingle();
  if (!credential || credential.revoked_at || (credential.expires_at && new Date(credential.expires_at) <= new Date())) return json({ error: 'invalid installation credential' }, 401);
  const duplicate = await supabase.from('telemetry_events').select('id').eq('event_id', eventId).maybeSingle();
  if (duplicate.data) return json({ accepted: true, duplicate: true });
  const { data: installation } = await supabase.from('registered_installations').select('id,application_id,company_id,branch_id').eq('id', credential.installation_id).single();
  if (!installation) return json({ error: 'installation not found' }, 404);
  const eventType = String(payload.event_type);
  const eventPayload = payload.payload || {};
  await supabase.from('telemetry_events').insert({ event_id: eventId, event_type: eventType, application_id: installation.application_id, company_id: installation.company_id, branch_id: installation.branch_id, installation_id: installation.id, payload: eventPayload });
  if (eventType === 'HEARTBEAT') {
    const receivedAt = new Date().toISOString();
    await supabase.from('installation_heartbeats').upsert({ installation_id: installation.id, last_seen_at: receivedAt, application_version: payload.application_version, platform: eventPayload.platform || null, health_status: eventPayload.health || 'OK' });
    await supabase.from('installation_heartbeat_history').insert({ installation_id: installation.id, received_at: receivedAt, application_version: payload.application_version || null, platform: eventPayload.platform || null, health_status: eventPayload.health || 'OK' });
  }
  if (eventType === 'FEEDBACK' || eventType === 'ERROR') {
    const severity = eventPayload.severity || 'LOW';
    await supabase.from('feedback_reports').upsert({
      report_reference: `TEL-${eventId.slice(0, 12)}`,
      application_id: installation.application_id,
      company_id: installation.company_id,
      branch_id: installation.branch_id,
      installation_id: installation.id,
      category: eventType === 'ERROR' ? 'SYSTEM_ERROR' : (eventPayload.category || 'GENERAL_FEEDBACK'),
      title: eventPayload.title || 'Telemetry report',
      description: eventPayload.description || eventPayload.message || null,
      severity,
      original_severity: severity,
      priority: severity,
      status: 'NEW',
      reporting_user_id: eventPayload.reporting_user_id || null,
      reporting_user_name: eventPayload.reporting_user_name || null,
      reporting_user_role: eventPayload.reporting_user_role || null,
      application_version: eventPayload.application_version || payload.application_version || null,
      device_metadata: eventPayload.device_metadata || {},
      error_code: eventPayload.error_code || null,
      application_module: eventPayload.application_module || eventPayload.component || null,
      source_event_id: eventPayload.source_event_id || eventId,
    }, { onConflict: 'source_event_id' });
  }
  await supabase.from('registration_credentials').update({ last_used_at: new Date().toISOString() }).eq('id', credential.id);
  return json({ accepted: true, duplicate: false });
}

async function feedback(request: Request, payload: any) {
  const installationKey = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const eventId = String(request.headers.get('x-idempotency-key') || payload?.event_id || '');
  if (!installationKey || !eventId || !payload?.event_type) return json({ error: 'missing authentication or event id' }, 400);
  const { data: credential } = await supabase.from('registration_credentials').select('id,installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(installationKey)).maybeSingle();
  if (!credential || credential.revoked_at || (credential.expires_at && new Date(credential.expires_at) <= new Date())) return json({ error: 'invalid installation credential' }, 401);
  const { data: installation } = await supabase.from('registered_installations').select('id,application_id,company_id,branch_id').eq('id', credential.installation_id).single();
  if (!installation) return json({ error: 'installation not found' }, 404);
  const value = payload.payload?.payload || payload.payload || {};
  if (payload.event_type === 'FEEDBACK_REPLY') {
    const { data: report } = await supabase.from('feedback_reports').select('id').eq('id', value.report_id).eq('company_id', installation.company_id).eq('installation_id', installation.id).maybeSingle();
    if (!report) return json({ error: 'report is not available for this installation' }, 403);
    const { data: message, error } = await supabase.from('feedback_messages').insert({ report_id: report.id, author_type: 'CUSTOMER', author_id: value.author_id || null, author_name: value.author_name || null, message: String(value.message || '').trim() }).select('id').single();
    if (error) return json({ error: 'response could not be saved' }, 400);
    await supabase.from('telemetry_events').upsert({ event_id: eventId, event_type: payload.event_type, application_id: installation.application_id, company_id: installation.company_id, branch_id: installation.branch_id, installation_id: installation.id, payload: value }, { onConflict: 'event_id' });
    return json({ accepted: true, message_id: message.id });
  }
  if (payload.event_type === 'FEEDBACK_ACKNOWLEDGE') {
    const { data: message } = await supabase.from('feedback_messages').select('id,report_id').eq('id', value.message_id).maybeSingle();
    if (!message) return json({ error: 'message not found' }, 404);
    const { data: report } = await supabase.from('feedback_reports').select('id').eq('id', message.report_id).eq('company_id', installation.company_id).eq('installation_id', installation.id).maybeSingle();
    if (!report) return json({ error: 'message is not available for this installation' }, 403);
    await supabase.from('feedback_delivery_receipts').upsert({ message_id: message.id, recipient_id: value.recipient_id || installation.id, delivered_at: value.delivered_at || new Date().toISOString(), read_at: value.read_at || null }, { onConflict: 'message_id,recipient_id' });
    return json({ accepted: true });
  }
  if (payload.event_type !== 'FEEDBACK') return json({ error: 'unsupported feedback event' }, 400);
  const severity = value.severity || 'LOW';
  const sourceEventId = value.source_event_id || eventId;
  const { data: existingReport } = await supabase.from('feedback_reports').select('id,report_reference').eq('source_event_id', sourceEventId).maybeSingle();
  if (existingReport) return json({ accepted: true, duplicate: true, report_id: existingReport.id, report_reference: existingReport.report_reference });
  const { data: report, error } = await supabase.from('feedback_reports').insert({
    report_reference: `TEL-${eventId.slice(0, 12)}`, application_id: installation.application_id, company_id: installation.company_id, branch_id: installation.branch_id, installation_id: installation.id,
    category: value.category || 'GENERAL_FEEDBACK', title: value.title || 'Customer feedback', description: value.description || null, severity, original_severity: severity, priority: severity, status: 'NEW',
    reporting_user_id: value.reporting_user_id || null, reporting_user_name: value.reporting_user_name || null, reporting_user_role: value.reporting_user_role || null,
    application_version: value.application_version || payload.application_version || null, device_metadata: value.device_metadata || {}, error_code: value.error_code || null, application_module: value.application_module || null, source_event_id: sourceEventId,
  }).select('id,report_reference').single();
  if (error) return json({ error: 'Feedback could not be saved. Please try again later.' }, 400);
  return json({ accepted: true, report_id: report.id, report_reference: report.report_reference });
}

Deno.serve(async (request) => {
  try {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    const payload = await requestBody(request);
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    if (path.endsWith('/v1/enrollment')) return await enroll(payload);
    if (path.endsWith('/v1/feedback')) return await feedback(request, payload);
    if (path.endsWith('/v1/telemetry')) return await telemetry(request, payload);
    return json({ error: 'not found' }, 404);
  } catch (error) { return json({ error: error instanceof Error ? error.message : 'request failed' }, 400); }
});
