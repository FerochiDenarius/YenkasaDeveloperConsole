import { contextBridge, ipcRenderer } from 'electron';
import type { DashboardData, DashboardFilters } from '../shared/dashboard';
import type { CompaniesPage, CompanyFilters } from '../shared/companies';
import type { InstallationDetails, InstallationFilters, InstallationsPage } from '../shared/installations';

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
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
});
