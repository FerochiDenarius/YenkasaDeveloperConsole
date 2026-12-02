import { contextBridge, ipcRenderer } from 'electron';
import type { DashboardData, DashboardFilters } from '../shared/dashboard';
import type { CompaniesPage, CompanyFilters } from '../shared/companies';
import type { InstallationDetails, InstallationFilters, InstallationsPage } from '../shared/installations';
import type { FeedbackDetails, FeedbackFilters, FeedbackPage } from '../shared/feedback';
import type { CreateEnrollmentToken, CreatedEnrollmentToken, EnrollmentTokenRow } from '../shared/enrollment';

contextBridge.exposeInMainWorld('developerConsole', {
  appInfo: () => ipcRenderer.invoke('app:info'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  testConfig: (payload: { projectUrl: string; publishableKey: string }) => ipcRenderer.invoke('config:test', payload),
  saveConfig: (payload: { projectUrl: string; publishableKey: string }) => ipcRenderer.invoke('config:save', payload),
  signIn: (payload: { identifier: string; password: string }) => ipcRenderer.invoke('auth:sign-in', payload),
  signOut: () => ipcRenderer.invoke('auth:sign-out'),
  session: () => ipcRenderer.invoke('auth:session'),
  resetPassword: (email: string) => ipcRenderer.invoke('auth:reset-password', email),
  loadDashboard: (filters: DashboardFilters) => ipcRenderer.invoke('dashboard:load', filters) as Promise<DashboardData>,
  loadCompanies: (filters: CompanyFilters) => ipcRenderer.invoke('companies:list', filters) as Promise<CompaniesPage>,
  loadInstallations: (filters: InstallationFilters) => ipcRenderer.invoke('installations:list', filters) as Promise<InstallationsPage>,
  loadInstallationDetails: (id: string) => ipcRenderer.invoke('installations:details', id) as Promise<InstallationDetails>,
  loadFeedback: (filters: FeedbackFilters) => ipcRenderer.invoke('feedback:list', filters) as Promise<FeedbackPage>,
  loadFeedbackDetails: (id: string) => ipcRenderer.invoke('feedback:details', id) as Promise<FeedbackDetails>,
  updateFeedback: (payload: { id: string; update: { status?: string; priority?: string; resolutionSummary?: string; fixedVersion?: string; workaround?: string; reason?: string } }) => ipcRenderer.invoke('feedback:update', payload),
  addFeedbackNote: (payload: { id: string; note: string }) => ipcRenderer.invoke('feedback:add-note', payload),
  addFeedbackMessage: (payload: { id: string; message: string }) => ipcRenderer.invoke('feedback:add-message', payload),
  listEnrollmentTokens: () => ipcRenderer.invoke('enrollment:list') as Promise<EnrollmentTokenRow[]>,
  createEnrollmentToken: (payload: CreateEnrollmentToken) => ipcRenderer.invoke('enrollment:create', payload) as Promise<CreatedEnrollmentToken>,
  revokeEnrollmentToken: (id: string) => ipcRenderer.invoke('enrollment:revoke', id) as Promise<void>,
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
});
