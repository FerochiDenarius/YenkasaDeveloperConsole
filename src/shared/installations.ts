export type InstallationFilters = {
  search: string;
  applicationKey: string;
  companyId: string;
  branchId: string;
  platform: string;
  version: string;
  connectivity: string;
  updateStatus: string;
  page: number;
  pageSize: number;
};

export type InstallationRow = {
  id: string;
  installationId: string;
  hostname: string;
  companyName: string;
  companyId: string | null;
  branchName: string;
  branchId: string | null;
  applicationName: string;
  applicationKey: string;
  platform: string;
  operatingSystemVersion: string;
  architecture: string;
  version: string;
  firstRegisteredAt: string;
  lastCommunicationAt: string | null;
  connectivityStatus: 'RECENTLY_SEEN' | 'NOT_RECENTLY_SEEN' | 'UNKNOWN';
  updateStatus: 'CURRENT' | 'OUTDATED' | 'UNKNOWN';
  activationStatus: string;
};

export type InstallationsStats = { total: number; recentlyConnected: number; notRecentlySeen: number; windows: number; macos: number; outdated: number };
export type InstallationsPage = { total: number; stats: InstallationsStats; rows: InstallationRow[]; refreshedAt: string };
export type InstallationDetails = { accounts?: { accountId: string; role: string; registeredAt: string }[]; accountsError?: string; installation: InstallationRow; heartbeats: { receivedAt: string; version: string; platform: string; health: string }[]; activity: { type: string; receivedAt: string; detail: string }[]; feedbackCount: number; errorCount: number };
