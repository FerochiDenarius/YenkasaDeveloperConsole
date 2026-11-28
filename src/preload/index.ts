import { contextBridge, ipcRenderer } from 'electron';
import type { DashboardData, DashboardFilters } from '../shared/dashboard';

contextBridge.exposeInMainWorld('developerConsole', {
  appInfo: () => ipcRenderer.invoke('app:info'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  testConfig: (payload: { projectUrl: string; publishableKey: string }) => ipcRenderer.invoke('config:test', payload),
  saveConfig: (payload: { projectUrl: string; publishableKey: string }) => ipcRenderer.invoke('config:save', payload),
  signIn: (payload: { email: string; password: string }) => ipcRenderer.invoke('auth:sign-in', payload),
  signOut: () => ipcRenderer.invoke('auth:sign-out'),
  session: () => ipcRenderer.invoke('auth:session'),
  resetPassword: (email: string) => ipcRenderer.invoke('auth:reset-password', email),
  loadDashboard: (filters: DashboardFilters) => ipcRenderer.invoke('dashboard:load', filters) as Promise<DashboardData>,
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
});
