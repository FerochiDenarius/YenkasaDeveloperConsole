import type { SupabaseClient } from '@supabase/supabase-js';
import type { DashboardData, DashboardFilters } from '../shared/dashboard';

type DashboardRpcResult = Partial<DashboardData> & { summary?: DashboardData['summary'] };

export async function loadDashboard(supabase: SupabaseClient, filters: DashboardFilters): Promise<DashboardData> {
  const { data: profile, error: profileError } = await supabase.from('developer_profiles').select('id').eq('is_active', true).maybeSingle();
  if (profileError || !profile) throw new Error('Developer authorization is required for dashboard data.');
  const params = { p_application_key: filters.applicationKey === 'all' ? null : filters.applicationKey, p_range: filters.range, p_from: filters.from || null, p_to: filters.to || null };
  const { data, error } = await supabase.rpc('developer_dashboard_data', params);
  if (error) throw new Error(error.message);
  const result = (data || {}) as DashboardRpcResult;
  return {
    filters,
    summary: result.summary || { registeredCompanies: 0, installations: 0, totalFeedback: 0, systemErrors: 0, openIssues: 0, resolvedIssues: 0 },
    trends: result.trends || [],
    distribution: result.distribution || [],
    recentReports: result.recentReports || [],
    applications: result.applications || [],
    topCompanies: result.topCompanies || [],
    refreshedAt: new Date().toISOString(),
  };
}
