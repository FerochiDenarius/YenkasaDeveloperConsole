import type { SupabaseClient } from '@supabase/supabase-js';
import type { InstallationDetails, InstallationFilters, InstallationsPage, InstallationRow } from '../shared/installations';

async function assertDeveloper(supabase: SupabaseClient) {
  const { data, error } = await supabase.from('developer_profiles').select('id').eq('is_active', true).maybeSingle();
  if (error || !data) throw new Error('Developer authorization is required for installation data.');
}

function mapRow(row: any): InstallationRow {
  return { id: row.id, installationId: row.installation_id, hostname: row.hostname || 'Not Available', companyName: row.company_name || 'Unknown company', companyId: row.company_id, branchName: row.branch_name || 'Unknown branch', branchId: row.branch_id, applicationName: row.application_name || 'Unknown application', applicationKey: row.application_key || '', platform: row.platform || 'unknown', operatingSystemVersion: row.operating_system_version || 'Not Available', architecture: row.architecture || 'Not Available', version: row.version || 'Unknown', firstRegisteredAt: row.first_registered_at || row.created_at, lastCommunicationAt: row.last_communication_at || null, connectivityStatus: row.connectivity_status || 'UNKNOWN', updateStatus: row.update_status || 'UNKNOWN', activationStatus: row.activation_status || 'UNKNOWN' };
}

export async function loadInstallations(supabase: SupabaseClient, filters: InstallationFilters): Promise<InstallationsPage> {
  await assertDeveloper(supabase);
  const { data, error } = await supabase.rpc('developer_installations_page', { p_search: filters.search || null, p_application_key: filters.applicationKey === 'all' ? null : filters.applicationKey, p_company_id: filters.companyId === 'all' ? null : filters.companyId, p_branch_id: filters.branchId === 'all' ? null : filters.branchId, p_platform: filters.platform === 'all' ? null : filters.platform, p_version: filters.version === 'all' ? null : filters.version, p_connectivity: filters.connectivity === 'all' ? null : filters.connectivity, p_update_status: filters.updateStatus === 'all' ? null : filters.updateStatus, p_limit: filters.pageSize, p_offset: (filters.page - 1) * filters.pageSize });
  if (error) throw new Error(error.message);
  const result = (data || {}) as { total?: number; rows?: any[]; stats?: InstallationsPage['stats'] };
  return { total: result.total || 0, rows: (result.rows || []).map(mapRow), stats: result.stats || { total: 0, recentlyConnected: 0, notRecentlySeen: 0, windows: 0, macos: 0, outdated: 0 }, refreshedAt: new Date().toISOString() };
}

export async function loadInstallationDetails(supabase: SupabaseClient, id: string): Promise<InstallationDetails> {
  await assertDeveloper(supabase);
  const { data, error } = await supabase.rpc('developer_installation_details', { p_installation_id: id });
  if (error) throw new Error(error.message);
  const result = (data || {}) as any;
  const accounts = await supabase.rpc('developer_installation_accounts', { p_installation_id: id });
  return { accounts: accounts.error ? undefined : accounts.data || [], accountsError: accounts.error ? 'Account registrations could not be loaded.' : undefined, installation: mapRow(result.installation || {}), heartbeats: result.heartbeats || [], activity: result.activity || [], feedbackCount: result.feedbackCount || 0, errorCount: result.errorCount || 0 };
}
