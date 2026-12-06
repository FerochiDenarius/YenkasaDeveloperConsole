import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(v => v.toString(16).padStart(2, '0')).join('');
const randomSecret = () => `${crypto.randomUUID()}-${crypto.randomUUID()}`;
const bodyLimit = 8 * 1024 * 1024;
const heartbeatRetentionMs = 90 * 24 * 60 * 60 * 1000;

async function rateLimit(installationId: string, bucket: string) {
  const { data, error } = await supabase.rpc('consume_telemetry_rate_limit', { p_key: `${bucket}:${installationId}`, p_limit: 180, p_window_seconds: 60 });
  if (error) return true;
  return data !== false;
}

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
  const { data: claimedToken, error: claimError } = await supabase.rpc('claim_device_enrollment_token', {
    p_token_hash: tokenHash,
    p_application_id: application.id,
    p_source_company_id: String(payload.company.source_company_id),
  });
  if (claimError) return json({ error: 'enrollment authorization unavailable' }, 503);
  if (!claimedToken) return json({ error: 'invalid, expired, exhausted or out-of-scope enrollment token' }, 401);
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
  // Recovery uses a new installation identity. Never overwrite an existing
  // installation or issue replacement credentials based on its public UUID.
  const { data: existingInstallation, error: lookupError } = await supabase.from('registered_installations').select('id').eq('installation_key', String(payload.installation.installation_id)).maybeSingle();
  if (lookupError) return json({ error: 'installation lookup unavailable' }, 503);
  if (existingInstallation) return json({ error: 'installation already enrolled; use existing credentials or authorized recovery' }, 409);
  const installation = await supabase.from('registered_installations').insert({ installation_key: String(payload.installation.installation_id), application_id: application.id, company_id: companyId, branch_id: branchId, platform: payload.installation.platform || 'unknown', version: payload.application_version || null, device_hostname: payload.installation.hostname || null, operating_system: payload.installation.operating_system || payload.installation.platform || null, operating_system_version: payload.installation.operating_system_version || payload.installation.platform_version || null, system_architecture: payload.installation.architecture || null, last_metadata_at: new Date().toISOString(), last_seen_at: new Date().toISOString() }).select('id').single();
  if (installation.error) return json({ error: 'installation registration failed' }, 500);
  const installationSecret = randomSecret();
  await supabase.from('registration_credentials').insert({ installation_id: installation.data.id, credential_hash: await sha256(installationSecret) });
  await supabase.from('installation_heartbeats').upsert({ installation_id: installation.data.id, last_seen_at: new Date().toISOString(), application_version: payload.application_version || null, platform: payload.installation.platform || null, health_status: 'OK' });
  await supabase.from('installation_heartbeat_history').insert({ installation_id: installation.data.id, received_at: new Date().toISOString(), application_version: payload.application_version || null, platform: payload.installation.platform || null, health_status: 'OK' });
  const auditPayload = { ...payload };
  delete auditPayload.enrollment_token;
  await supabase.from('registration_events').insert({ event_id: crypto.randomUUID(), event_type: 'ENROLLMENT', application_id: application.id, company_id: companyId, branch_id: branchId, installation_id: installation.data.id, source_company_id: String(payload.company.source_company_id), source_branch_id: payload.branch?.source_branch_id ? String(payload.branch.source_branch_id) : null, payload: auditPayload });
  return json({ central_company_id: companyId, central_branch_id: branchId, installation_key: installationSecret });
}

async function telemetry(request: Request, payload: any) {
  const installationKey = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const eventId = String(request.headers.get('x-idempotency-key') || payload?.event_id || '');
  if (!installationKey || !eventId || !payload?.event_type) return json({ error: 'missing authentication or event id' }, 400);
  const { data: credential } = await supabase.from('registration_credentials').select('id,installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(installationKey)).maybeSingle();
  if (!credential || credential.revoked_at || (credential.expires_at && new Date(credential.expires_at) <= new Date())) return json({ error: 'invalid installation credential' }, 401);
  if (!await rateLimit(credential.installation_id, 'telemetry')) return json({ error: 'Too many telemetry requests. Please retry shortly.' }, 429);
  const duplicate = await supabase.from('telemetry_events').select('id').eq('event_id', eventId).maybeSingle();
  if (duplicate.data) return json({ accepted: true, duplicate: true });
  const { data: installation } = await supabase.from('registered_installations').select('id,application_id,company_id,branch_id').eq('id', credential.installation_id).single();
  if (!installation) return json({ error: 'installation not found' }, 404);
  const eventType = String(payload.event_type);
  // The SDK sends an event envelope whose business data is nested inside
  // payload.payload. Older clients may send the business data directly, so
  // accept both shapes while always storing the normalized event payload.
  const envelope = payload.payload && typeof payload.payload === 'object' ? payload.payload : {};
  const eventPayload = envelope.payload && typeof envelope.payload === 'object' ? envelope.payload : envelope;
  const applicationVersion = envelope.application_version || eventPayload.application_version || null;
  if (eventType === 'COMPANY_REGISTER' || eventType === 'COMPANY_UPDATE') {
    const sourceCompanyId = String(eventPayload.source_company_id || '').trim();
    const companyName = String(eventPayload.company_name || '').trim();
    if (!sourceCompanyId || !companyName) return json({ error: 'company identity is required' }, 400);
    const { data: companyApp } = await supabase.from('company_applications').select('company_id').eq('company_id', installation.company_id).eq('application_id', installation.application_id).eq('source_company_id', sourceCompanyId).maybeSingle();
    if (!companyApp) return json({ error: 'company identity is not authorized for this installation' }, 403);
    const { error } = await supabase.from('registered_companies').update({ company_name: companyName, country: eventPayload.country || null, industry: eventPayload.industry || null, contact_email: eventPayload.contact_email || null, updated_at: new Date().toISOString() }).eq('id', installation.company_id);
    if (error) return json({ error: 'company update could not be saved' }, 400);
  }
  if (eventType === 'BRANCH_REGISTER' || eventType === 'BRANCH_UPDATE') {
    const sourceBranchId = String(eventPayload.source_branch_id || '').trim();
    const branchName = String(eventPayload.branch_name || eventPayload.branch_code || '').trim();
    if (!sourceBranchId || !branchName) return json({ error: 'branch identity is required' }, 400);
    const { data: branch, error } = await supabase.from('registered_branches').upsert({ company_id: installation.company_id, branch_key: sourceBranchId, branch_name: branchName, updated_at: new Date().toISOString() }, { onConflict: 'company_id,branch_key' }).select('id').single();
    if (error || !branch) return json({ error: 'branch update could not be saved' }, 400);
  }
  if (eventType === 'HEARTBEAT') {
    const receivedAt = new Date().toISOString();
    const installationUpdate: Record<string, unknown> = {
      version: applicationVersion,
      operating_system: eventPayload.operating_system || eventPayload.platform || null,
      operating_system_version: eventPayload.operating_system_version || eventPayload.platform_version || null,
      system_architecture: eventPayload.architecture || null,
      device_hostname: eventPayload.hostname || null,
      last_metadata_at: receivedAt,
      last_seen_at: receivedAt,
    };
    if (eventPayload.branch_id) {
      const { data: branch } = await supabase.from('registered_branches').select('id').eq('company_id', installation.company_id).eq('branch_key', String(eventPayload.branch_id)).maybeSingle();
      if (branch?.id) installationUpdate.branch_id = branch.id;
    }
    await supabase.from('registered_installations').update(installationUpdate).eq('id', installation.id);
    await supabase.from('installation_heartbeats').upsert({ installation_id: installation.id, last_seen_at: receivedAt, application_version: applicationVersion, platform: eventPayload.platform || null, health_status: eventPayload.health || 'OK' });
    await supabase.from('installation_heartbeat_history').insert({ installation_id: installation.id, received_at: receivedAt, application_version: applicationVersion, platform: eventPayload.platform || null, health_status: eventPayload.health || 'OK' });
    await supabase.from('installation_heartbeat_history').delete().eq('installation_id', installation.id).lt('received_at', new Date(Date.now() - heartbeatRetentionMs).toISOString());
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
      application_version: eventPayload.application_version || applicationVersion,
      device_metadata: eventPayload.device_metadata || {},
      error_code: eventPayload.error_code || null,
      application_module: eventPayload.application_module || eventPayload.component || null,
      source_event_id: eventPayload.source_event_id || eventId,
    }, { onConflict: 'source_event_id' });
  }
  const { error: eventError } = await supabase.from('telemetry_events').insert({ event_id: eventId, event_type: eventType, application_id: installation.application_id, company_id: installation.company_id, branch_id: installation.branch_id, installation_id: installation.id, payload: eventPayload });
  if (eventError && !String(eventError.message || '').toLowerCase().includes('duplicate')) return json({ error: 'telemetry event could not be saved' }, 400);
  await supabase.from('registration_credentials').update({ last_used_at: new Date().toISOString() }).eq('id', credential.id);
  return json({ accepted: true, duplicate: false });
}

async function feedback(request: Request, payload: any) {
  const installationKey = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const eventId = String(request.headers.get('x-idempotency-key') || payload?.event_id || '');
  if (!installationKey || !eventId || !payload?.event_type) return json({ error: 'missing authentication or event id' }, 400);
  const { data: credential } = await supabase.from('registration_credentials').select('id,installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(installationKey)).maybeSingle();
  if (!credential || credential.revoked_at || (credential.expires_at && new Date(credential.expires_at) <= new Date())) return json({ error: 'invalid installation credential' }, 401);
  if (!await rateLimit(credential.installation_id, 'feedback')) return json({ error: 'Too many feedback requests. Please retry shortly.' }, 429);
  const { data: installation } = await supabase.from('registered_installations').select('id,application_id,company_id,branch_id').eq('id', credential.installation_id).single();
  if (!installation) return json({ error: 'installation not found' }, 404);
  const value = payload.payload?.payload || payload.payload || {};
  const { data: processedEvent } = await supabase.from('telemetry_events').select('id').eq('event_id', eventId).maybeSingle();
  if (processedEvent) return json({ accepted: true, duplicate: true });
  if (payload.event_type === 'FEEDBACK_REPLY') {
    const { data: report } = await supabase.from('feedback_reports').select('id,reporting_user_id').eq('id', value.report_id).eq('company_id', installation.company_id).eq('installation_id', installation.id).maybeSingle();
    if (!report) return json({ error: 'report is not available for this installation' }, 403);
    if (!value.author_id || value.author_id !== report.reporting_user_id) return json({ error: 'report is not available for this user' }, 403);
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
  if (payload.event_type === 'FEEDBACK_SYNC') {
    const reportingUserId = String(value.reporting_user_id || '').trim();
    if (!reportingUserId) return json({ error: 'reporting user is required' }, 400);
    const query = supabase.from('feedback_reports').select('id,report_reference,title,description,category,priority,status,submitted_at,updated_at,resolution_summary,fixed_version,workaround,application_version,device_metadata').eq('company_id', installation.company_id).eq('installation_id', installation.id).eq('reporting_user_id', reportingUserId).order('submitted_at', { ascending: false }).limit(50);
    const { data: reports, error } = await query;
    if (error) return json({ error: 'feedback could not be loaded' }, 400);
    const result = [];
    for (const report of reports || []) {
      const { data: messages } = await supabase.from('feedback_messages').select('id,author_type,author_id,author_name,message,created_at').eq('report_id', report.id).order('created_at', { ascending: true });
      const { data: attachments } = await supabase.from('feedback_attachments').select('id,file_name,content_type,file_size,storage_path,created_at').eq('report_id', report.id).order('created_at', { ascending: true });
      const safeAttachments = [];
      for (const attachment of attachments || []) {
        const signed = await supabase.storage.from('feedback-attachments').createSignedUrl(attachment.storage_path, 600);
        safeAttachments.push({ id: attachment.id, fileName: attachment.file_name, contentType: attachment.content_type, fileSize: attachment.file_size, createdAt: attachment.created_at, signedUrl: signed.data?.signedUrl || null });
      }
      result.push({ id: report.id, reference: report.report_reference, title: report.title, description: report.description, category: report.category, priority: report.priority, status: report.status, submittedAt: report.submitted_at, updatedAt: report.updated_at, resolutionSummary: report.resolution_summary, fixedVersion: report.fixed_version, workaround: report.workaround, applicationVersion: report.application_version, deviceMetadata: report.device_metadata, messages: messages || [], attachments: safeAttachments });
    }
    return json({ reports: result });
  }
  if (payload.event_type === 'FEEDBACK_ATTACHMENT') {
    const reportId = String(value.report_id || '').trim();
    const fileName = String(value.file_name || '').trim();
    const contentType = String(value.content_type || '').toLowerCase();
    const encoded = String(value.data_base64 || '');
    if (!reportId || !fileName || !['image/png', 'image/jpeg', 'image/webp'].includes(contentType) || !encoded || encoded.length > 7 * 1024 * 1024) return json({ error: 'invalid feedback attachment' }, 400);
    const { data: report } = await supabase.from('feedback_reports').select('id,company_id,installation_id').or(`id.eq.${reportId},source_event_id.eq.${reportId}`).eq('company_id', installation.company_id).eq('installation_id', installation.id).maybeSingle();
    if (!report) return json({ error: 'report is not available for this installation' }, 403);
    const binary = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    if (binary.length === 0 || binary.length > 5 * 1024 * 1024) return json({ error: 'attachment must be 5 MB or smaller' }, 400);
    const storagePath = `${installation.company_id}/${installation.id}/${report.id}/${crypto.randomUUID()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const upload = await supabase.storage.from('feedback-attachments').upload(storagePath, binary, { contentType, upsert: false });
    if (upload.error) return json({ error: 'attachment could not be stored' }, 400);
    const { data: attachment, error } = await supabase.from('feedback_attachments').insert({ report_id: report.id, storage_path: storagePath, file_name: fileName, content_type: contentType, file_size: binary.length }).select('id').single();
    if (error) return json({ error: 'attachment record could not be saved' }, 400);
    return json({ accepted: true, attachment_id: attachment.id });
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

// Read-only authorization: telemetry credentials do not themselves grant workspace access.
async function deviceAuthorization(request: Request, payload: any) {
  const secret = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!secret || !payload?.installation_id || !payload?.application_key) return json({ error: 'missing installation authentication' }, 401);
  const { data: credential, error: credentialError } = await supabase.from('registration_credentials').select('installation_id,revoked_at,expires_at').eq('credential_hash', await sha256(secret)).maybeSingle();
  if (credentialError) return json({ error: 'authorization unavailable' }, 503);
  if (!credential || credential.revoked_at || (credential.expires_at && new Date(credential.expires_at) <= new Date())) return json({ authorized: false, reason: 'INVALID_CREDENTIAL' }, 401);
  const application = await appByKey(payload.application_key);
  const { data: installation, error } = await supabase.from('registered_installations').select('id,installation_key,application_id,company_id,activation_status').eq('id', credential.installation_id).eq('application_id', application.id).eq('installation_key', String(payload.installation_id)).maybeSingle();
  if (error) return json({ error: 'authorization unavailable' }, 503);
  if (!installation) return json({ authorized: false, reason: 'INSTALLATION_MISMATCH' }, 403);
  const status = String(installation.activation_status || 'UNKNOWN').toUpperCase();
  return json({ authorized: status === 'ACTIVE' || status === 'ACTIVATED', activation_status: status, installation_id: installation.installation_key, central_company_id: installation.company_id, checked_at: new Date().toISOString() });
}

// Installation-reported account registration; never grants school permissions.
async function registerInstallationAccount(request: Request, payload: any) {
  const authorization = await deviceAuthorization(request, payload);
  if (!authorization.ok) return authorization;
  const decision = await authorization.json();
  if (!decision.authorized) return json({ error: 'installation is not authorized' }, 403);
  const accountId = typeof payload.source_account_id === 'string' ? payload.source_account_id.trim() : '';
  const role = typeof payload.account_role === 'string' ? payload.account_role.trim() : '';
  if (!accountId || accountId.length > 128 || !role || role.length > 80) return json({ error: 'invalid account identity' }, 400);
  const { data: installation, error: lookupError } = await supabase.from('registered_installations').select('id').eq('installation_key', decision.installation_id).eq('company_id', decision.central_company_id).maybeSingle();
  if (lookupError || !installation) return json({ error: 'installation unavailable' }, 503);
  if (!await rateLimit(installation.id, 'telemetry')) return json({ error: 'Too many requests' }, 429);
  const { error } = await supabase.from('installation_account_registrations').upsert({
    installation_id: installation.id, source_account_id: accountId, account_role: role,
  }, { onConflict: 'installation_id,source_account_id', ignoreDuplicates: true });
  if (error) return json({ error: 'account registration unavailable' }, 503);
  return json({ registered: true, installation_id: decision.installation_id, source_account_id: accountId });
}

Deno.serve(async (request) => {
  try {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    const payload = await requestBody(request);
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    if (path.endsWith('/v1/installation-account')) return await registerInstallationAccount(request, payload);
    if (path.endsWith('/v1/device-authorization')) return await deviceAuthorization(request, payload);
    if (path.endsWith('/v1/enrollment')) return await enroll(payload);
    if (path.endsWith('/v1/feedback')) return await feedback(request, payload);
    if (path.endsWith('/v1/telemetry')) return await telemetry(request, payload);
    return json({ error: 'not found' }, 404);
  } catch (error) { return json({ error: error instanceof Error && error.message === 'payload too large' ? 'feedback payload is too large' : 'request failed' }, 400); }
});
