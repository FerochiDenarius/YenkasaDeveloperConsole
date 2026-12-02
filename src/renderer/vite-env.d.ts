interface Window {
  developerConsole: {
    appInfo: () => Promise<{ version: string }>;
    getConfig: () => Promise<{ configured: boolean; projectUrl?: string; savedAt?: string }>;
    testConfig: (payload: { projectUrl: string; publishableKey: string }) => Promise<{ ok: boolean; projectUrl: string }>;
    saveConfig: (payload: { projectUrl: string; publishableKey: string }) => Promise<{ configured: boolean; projectUrl: string; savedAt: string }>;
    signIn: (payload: { identifier: string; password: string }) => Promise<{ user: { id: string; email?: string; username?: string; displayName?: string } }>;
    signOut: () => Promise<{ ok: boolean }>;
    session: () => Promise<{ authenticated: boolean; user?: { id: string; email?: string } }>;
    resetPassword: (email: string) => Promise<{ ok: boolean }>;
    loadDashboard: (filters: import('../shared/dashboard').DashboardFilters) => Promise<import('../shared/dashboard').DashboardData>;
    loadCompanies: (filters: import('../shared/companies').CompanyFilters) => Promise<import('../shared/companies').CompaniesPage>;
    loadInstallations: (filters: import('../shared/installations').InstallationFilters) => Promise<import('../shared/installations').InstallationsPage>;
    loadInstallationDetails: (id: string) => Promise<import('../shared/installations').InstallationDetails>;
    loadFeedback: (filters: import('../shared/feedback').FeedbackFilters) => Promise<import('../shared/feedback').FeedbackPage>;
    loadFeedbackDetails: (id: string) => Promise<import('../shared/feedback').FeedbackDetails>;
    updateFeedback: (payload: { id: string; update: { status?: string; priority?: string; resolutionSummary?: string; fixedVersion?: string; workaround?: string; reason?: string } }) => Promise<void>;
    addFeedbackNote: (payload: { id: string; note: string }) => Promise<void>;
    addFeedbackMessage: (payload: { id: string; message: string }) => Promise<void>;
    listEnrollmentTokens: () => Promise<import('../shared/enrollment').EnrollmentTokenRow[]>;
    createEnrollmentToken: (payload: import('../shared/enrollment').CreateEnrollmentToken) => Promise<import('../shared/enrollment').CreatedEnrollmentToken>;
    revokeEnrollmentToken: (id: string) => Promise<void>;
    openExternal: (url: string) => Promise<void>;
  };
}
