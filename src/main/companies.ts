import type { SupabaseClient } from '@supabase/supabase-js';
import type { CompaniesPage, CompanyFilters, CompanyRow, CompanyPageStats } from '../shared/companies';

export async function loadCompanies(supabase: SupabaseClient, filters: CompanyFilters): Promise<CompaniesPage> {
  const { data: profile, error: profileError } = await supabase.from('developer_profiles').select('id').eq('is_active', true).maybeSingle();
  if (profileError || !profile) throw new Error('Developer authorization is required for company data.');
  const { data, error } = await supabase.rpc('developer_companies_page', { p_search: filters.search || null, p_application_key: filters.applicationKey === 'all' ? null : filters.applicationKey, p_status: filters.status === 'all' ? null : filters.status, p_limit: filters.pageSize, p_offset: (filters.page - 1) * filters.pageSize });
  if (error) throw new Error(error.message);
  const result = (data || {}) as { total?: number; rows?: any[]; stats?: CompanyPageStats };
  const rows: CompanyRow[] = (result.rows || []).map(row => ({ id: row.id, companyName: row.company_name, companyKey: row.company_key, createdAt: row.created_at, updatedAt: row.updated_at, branches: row.branches || 0, installations: row.installations || 0, feedback: row.feedback || 0, lastSeenAt: row.last_seen_at || null, connectivityStatus: row.connectivity_status || 'UNKNOWN', applications: row.applications || [] }));
  if (rows.length) {
    const { data: industries, error: industryError } = await supabase.from('registered_companies').select('id,industry').in('id', rows.map(row => row.id));
    if (industryError) throw new Error(industryError.message);
    const byId = new Map((industries || []).map(row => [row.id, row.industry]));
    rows.forEach(row => { row.industry = byId.get(row.id) ?? null; });
  }
  return { total: result.total || 0, rows, stats: result.stats || { totalCompanies: 0, activeCompanies: 0, branches: 0, installations: 0 }, filters, refreshedAt: new Date().toISOString() } as CompaniesPage;
}
