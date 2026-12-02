export type EnrollmentTokenRow = {
  id: string; label?: string; applicationKey: string; expiresAt: string; maxUses: number; usedCount: number;
  revokedAt?: string; createdAt: string; lastUsedAt?: string; scopeCompanyId?: string; scopeSourceCompanyId?: string; status: 'ACTIVE'|'CONSUMED'|'EXPIRED'|'REVOKED';
};
export type CreateEnrollmentToken = { applicationKey: string; expiresAt: string; maxUses: number; label?: string; scopeCompanyId?: string; scopeSourceCompanyId?: string };
export type CreatedEnrollmentToken = EnrollmentTokenRow & { token: string };