export type CompanyFilters = { search: string; applicationKey: string; status: string; page: number; pageSize: number };
export type CompanyRow = { id: string; companyName: string; companyKey: string; industry?: string | null; createdAt: string; updatedAt: string; branches: number; installations: number; feedback: number; lastSeenAt: string | null; connectivityStatus: 'RECENTLY_SEEN' | 'LAST_SEEN' | 'UNKNOWN'; applications: { applicationKey: string; displayName: string }[] };
export type CompanyPageStats = { totalCompanies: number; activeCompanies: number; branches: number; installations: number };
export type CompaniesPage = { total: number; stats: CompanyPageStats; rows: CompanyRow[]; filters: CompanyFilters; refreshedAt: string };
