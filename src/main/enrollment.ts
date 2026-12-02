import type { SupabaseClient } from '@supabase/supabase-js';
import type { CreateEnrollmentToken, CreatedEnrollmentToken, EnrollmentTokenRow } from '../shared/enrollment';

export async function listEnrollmentTokens(client: SupabaseClient): Promise<EnrollmentTokenRow[]> {
  const { data, error } = await client.rpc('developer_enrollment_tokens');
  if (error) throw error;
  return (data || []) as EnrollmentTokenRow[];
}
export async function createEnrollmentToken(client: SupabaseClient, input: CreateEnrollmentToken): Promise<CreatedEnrollmentToken> {
  const { data, error } = await client.rpc('developer_create_enrollment_token', { p_application_key: input.applicationKey, p_expires_at: input.expiresAt, p_max_uses: input.maxUses, p_label: input.label || null, p_scope_company_id: input.scopeCompanyId || null, p_scope_source_company_id: input.scopeSourceCompanyId || null });
  if (error) throw error;
  return data as CreatedEnrollmentToken;
}
export async function revokeEnrollmentToken(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.rpc('developer_revoke_enrollment_token', { p_token_id: id });
  if (error) throw error;
}