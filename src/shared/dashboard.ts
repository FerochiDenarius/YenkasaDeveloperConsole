export type DateRange = 'today' | '7d' | '30d' | '90d' | 'all';

export type DashboardFilters = {
  applicationKey: string;
  range: DateRange;
  from?: string;
  to?: string;
};

export type DashboardSummary = {
  registeredCompanies: number;
  installations: number;
  totalFeedback: number;
  systemErrors: number;
  openIssues: number;
  resolvedIssues: number;
};

export type TrendPoint = { date: string; totalReports: number; systemErrors: number; userFeedback: number };
export type ReportDistribution = { type: string; count: number; percentage: number };
export type RecentReport = { id: string; reference: string; title: string; applicationName: string; companyName: string; branchName: string; submittedAt: string; category: string; severity: string; status: string };
export type RegisteredApplication = { id: string; applicationKey: string; displayName: string; latestVersion: string | null; companies: number; installations: number; health: 'Healthy' | 'Warning' | 'Critical' | 'No Data' };
export type TopCompany = { id: string; companyName: string; totalReports: number; unresolvedReports: number };

export type DashboardData = {
  filters: DashboardFilters;
  summary: DashboardSummary;
  trends: TrendPoint[];
  distribution: ReportDistribution[];
  recentReports: RecentReport[];
  applications: RegisteredApplication[];
  topCompanies: TopCompany[];
  refreshedAt: string;
};
