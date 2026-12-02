import type { SupabaseClient } from '@supabase/supabase-js';
import type { FeedbackDetails, FeedbackFilters, FeedbackPage, FeedbackRow } from '../shared/feedback';

async function assertDeveloper(supabase: SupabaseClient) {
  const { data, error } = await supabase.from('developer_profiles').select('id').eq('is_active', true).maybeSingle();
  if (error || !data) throw new Error('Developer authorization is required for feedback data.');
}

const mapRow = (row: any): FeedbackRow => ({
  id: row.id,
  reference: row.reference ?? row.report_reference,
  title: row.title,
  description: row.description ?? '',
  category: row.category,
  originalSeverity: row.originalSeverity ?? row.original_severity ?? row.severity ?? 'MEDIUM',
  priority: row.priority ?? row.severity ?? 'MEDIUM',
  status: row.status,
  submittedAt: row.submittedAt ?? row.submitted_at,
  applicationName: row.applicationName ?? row.application_name ?? 'Unknown application',
  applicationKey: row.applicationKey ?? row.application_key ?? '',
  applicationVersion: row.applicationVersion ?? row.application_version ?? null,
  companyId: row.companyId ?? row.company_id ?? null,
  companyName: row.companyName ?? row.company_name ?? 'Unknown company',
  branchId: row.branchId ?? row.branch_id ?? null,
  branchName: row.branchName ?? row.branch_name ??
    ((row.branchId ?? row.branch_id) ? 'Unknown branch' : 'Not assigned'),
  installationId: row.installationId ?? row.installation_id ?? null,
  errorCode: row.errorCode ?? row.error_code ?? null,
  applicationModule: row.applicationModule ?? row.application_module ?? null,
});

const mapDetails = (row: any): FeedbackDetails['report'] => ({
  ...mapRow(row),
  reportingUserId: row.reportingUserId ?? row.reporting_user_id ?? null,
  reportingUserName: row.reportingUserName ?? row.reporting_user_name ?? null,
  reportingUserRole: row.reportingUserRole ?? row.reporting_user_role ?? null,
  deviceMetadata: row.deviceMetadata ?? row.device_metadata ?? {},
  resolutionSummary: row.resolutionSummary ?? row.resolution_summary ?? null,
  fixedVersion: row.fixedVersion ?? row.fixed_version ?? null,
  workaround: row.workaround ?? null,
});

export async function loadFeedback(supabase: SupabaseClient, filters: FeedbackFilters): Promise<FeedbackPage> {
  await assertDeveloper(supabase);
  const { data, error } = await supabase.rpc('developer_feedback_page', {
    p_search: filters.search || null, p_application_key: filters.applicationKey === 'all' ? null : filters.applicationKey,
    p_company_id: filters.companyId === 'all' ? null : filters.companyId, p_branch_id: filters.branchId === 'all' ? null : filters.branchId,
    p_category: filters.category === 'all' ? null : filters.category, p_priority: filters.priority === 'all' ? null : filters.priority,
    p_status: filters.status === 'all' ? null : filters.status, p_from: null, p_to: null, p_limit: filters.pageSize, p_offset: (filters.page - 1) * filters.pageSize,
  });
  if (error) throw new Error(error.message);
  const result = (data || {}) as { total?: number; rows?: any[]; stats?: Partial<FeedbackPage['stats']> };
  return { total: result.total || 0, rows: (result.rows || []).map(mapRow), stats: { total: result.stats?.total || 0, new: result.stats?.new || 0, open: result.stats?.open || 0, inProgress: result.stats?.inProgress || 0, resolved: result.stats?.resolved || 0, critical: result.stats?.critical || 0 }, filters, refreshedAt: new Date().toISOString() };
}

export async function loadFeedbackDetails(supabase: SupabaseClient, id: string): Promise<FeedbackDetails> {
  await assertDeveloper(supabase);
  const { data, error } = await supabase.rpc('developer_feedback_details', { p_report_id: id });
  if (error) throw new Error(error.message);
  const result = (data || {}) as any;
  const attachments = await Promise.all(
    (result.attachments || []).map(async (item: any) => {
      const storagePath = item.storagePath ?? item.storage_path;
      const fileName = item.fileName ?? item.file_name ?? 'attachment';

      const attachment = {
        id: item.id,
        fileName,
        contentType: item.contentType ?? item.content_type,
        fileSize: item.fileSize ?? item.file_size,
        storagePath,
        createdAt: item.createdAt ?? item.created_at,
        signedUrl: null as string | null,
        downloadUrl: null as string | null,
        accessError: null as string | null,
      };

      if (!storagePath) {
        return {
          ...attachment,
          accessError: 'Missing storage path.',
        };
      }

      try {
        const bucket = supabase.storage.from('feedback-attachments');

        const preview = await bucket.createSignedUrl(
          storagePath, 600
        );

        const download = await bucket.createSignedUrl(
          storagePath, 600, { download: fileName }
        );

        return {
          ...attachment,
          signedUrl: preview.data?.signedUrl ?? null,
          downloadUrl: download.data?.signedUrl ?? null,
          accessError: preview.error
            ? 'Unable to access attachment.'
            : null,
        };
      } catch {
        return {
          ...attachment,
          accessError: 'Unable to retrieve attachment.',
        };
      }
    })
  );

  return {
    report: mapDetails(result.report || {}),
    messages: result.messages || [],
    attachments,
    notes: result.notes || [],
    history: result.history || [],
  };
}

export async function updateFeedback(supabase: SupabaseClient, id: string, update: { status?: string; priority?: string; resolutionSummary?: string; fixedVersion?: string; workaround?: string; reason?: string }) {
  await assertDeveloper(supabase);
  const { error } = await supabase.rpc('developer_feedback_update', { p_report_id: id, p_status: update.status || null, p_priority: update.priority || null, p_resolution_summary: update.resolutionSummary ?? null, p_fixed_version: update.fixedVersion ?? null, p_workaround: update.workaround ?? null, p_reason: update.reason || null });
  if (error) throw new Error(error.message);
}

export async function addFeedbackNote(supabase: SupabaseClient, id: string, note: string) {
  await assertDeveloper(supabase);
  const { error } = await supabase.rpc('developer_feedback_add_note', { p_report_id: id, p_note: note });
  if (error) throw new Error(error.message);
}

export async function addFeedbackMessage(supabase: SupabaseClient, id: string, message: string) {
  await assertDeveloper(supabase);
  const { error } = await supabase.rpc('developer_feedback_add_message', { p_report_id: id, p_message: message });
  if (error) throw new Error(error.message);
}
