import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron';
import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { existsSync, readFileSync, unlinkSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { isValidSupabaseUrl, normalizeSupabaseUrl } from '../shared/validation';
import type { DashboardFilters } from '../shared/dashboard';
import { loadDashboard } from './dashboard';
import { loadCompanies } from './companies';
import type { CompanyFilters } from '../shared/companies';
import { loadInstallations, loadInstallationDetails } from './installations';
import type { InstallationFilters } from '../shared/installations';
import { loadFeedback, loadFeedbackDetails, updateFeedback, addFeedbackNote, addFeedbackMessage } from './feedback';
import type { FeedbackFilters } from '../shared/feedback';
import { listEnrollmentTokens, createEnrollmentToken, revokeEnrollmentToken } from './enrollment';
import type { CreateEnrollmentToken } from '../shared/enrollment';

const APP_VERSION = '0.1.1';
const CONFIG_FILE = 'developer-console-config.json';
const SESSION_FILE = 'developer-console-session.bin';

type StoredConfig = { projectUrl: string; publishableKeyEncrypted: string; savedAt: string };
type PublicConfig = { configured: boolean; projectUrl?: string; savedAt?: string };

let mainWindow: BrowserWindow | null = null;
let client: SupabaseClient | null = null;
let currentUser: User | null = null;
let currentSession: Session | null = null;

function configPath() { return join(app.getPath('userData'), CONFIG_FILE); }
function sessionPath() { return join(app.getPath('userData'), SESSION_FILE); }

function readConfig(): StoredConfig | null {
  try {
    if (!existsSync(configPath())) return null;
    return JSON.parse(readFileSync(configPath(), 'utf8')) as StoredConfig;
  } catch { return null; }
}

function decryptKey(config: StoredConfig): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Operating-system credential storage is unavailable.');
  return safeStorage.decryptString(Buffer.from(config.publishableKeyEncrypted, 'base64'));
}

function getClient(): SupabaseClient {
  if (client) return client;
  const config = readConfig();
  if (!config) throw new Error('Configure the Supabase database before signing in.');
  client = createClient(config.projectUrl, decryptKey(config), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { transport: WebSocket as unknown as typeof globalThis.WebSocket },
  });
  return client;
}

async function testConnection(projectUrl: string, publishableKey: string) {
  const url = normalizeSupabaseUrl(projectUrl);
  const key = publishableKey.trim();
  if (!isValidSupabaseUrl(url)) throw new Error('Enter a valid Supabase project URL.');
  if (!key) throw new Error('Enter the Supabase publishable/anon key.');
  if (key.startsWith('sb_secret_')) throw new Error('Use a publishable or anon key, not a secret key.');
  if (key.split('.').length === 3) { try { const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')); if (payload.role !== 'anon') throw new Error('Use an anon key, not a privileged key.'); } catch { throw new Error('Use a valid anon or publishable key.'); } }
  const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Supabase connection failed (${response.status}).`);
  return { ok: true, projectUrl: url };
}

function saveConfig(projectUrl: string, publishableKey: string): PublicConfig {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Operating-system credential storage is unavailable.');
  const encrypted = safeStorage.encryptString(publishableKey.trim()).toString('base64');
  const stored: StoredConfig = { projectUrl: normalizeSupabaseUrl(projectUrl), publishableKeyEncrypted: encrypted, savedAt: new Date().toISOString() };
  const temporary = configPath() + '.tmp';
  writeFileSync(temporary, JSON.stringify(stored), { mode: 0o600 });
  try {
    // Remove persisted credentials before switching projects; fail closed if removal fails.
    if (existsSync(sessionPath())) unlinkSync(sessionPath());
    renameSync(temporary, configPath());
  } catch (error) { try { unlinkSync(temporary); } catch { /* best effort */ } throw error; }
  clearSession();
  client = null;
  return { configured: true, projectUrl: stored.projectUrl, savedAt: stored.savedAt };
}

function publicConfig(): PublicConfig {
  const config = readConfig();
  return config ? { configured: true, projectUrl: config.projectUrl, savedAt: config.savedAt } : { configured: false };
}

function friendlyAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  if (normalized.includes('websocket') || normalized.includes('native websocket')) {
    return 'The sign-in service could not start. Please restart the Developer Console and try again.';
  }
  if (normalized.includes('invalid login credentials') || normalized.includes('invalid developer credentials') || normalized.includes('invalid_credentials')) {
    return 'The username/email or password is incorrect.';
  }
  if (normalized.includes('pgrst205') || normalized.includes('developer_profiles') || normalized.includes('database has not been initialized')) {
    return 'The Developer Console database is not initialized yet. Apply the Developer Console migrations, then try again.';
  }
  if (normalized.includes('email not confirmed')) {
    return 'Please confirm the developer account email before signing in.';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('fetch failed') || normalized.includes('network') || normalized.includes('enotfound') || normalized.includes('econnrefused')) {
    return 'The Developer Console could not reach the database. Check your internet connection and database configuration.';
  }
  if (normalized.includes('functions/v1/developer-login') && normalized.includes('404')) {
    return 'Username sign-in is not enabled on this database yet. Apply the latest Developer Console database migration and deploy the username login function.';
  }
  return message.replace(/^Error:\s*/i, '').trim() || 'Sign-in failed. Check your details and try again.';
}

function writeEncryptedSession(session: Session) {
  if (!safeStorage.isEncryptionAvailable()) return;
  const encrypted = safeStorage.encryptString(JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token })).toString('base64');
  writeFileSync(sessionPath(), encrypted, { mode: 0o600 });
}

function clearSession() {
  currentUser = null;
  currentSession = null;
  try { if (existsSync(sessionPath())) unlinkSync(sessionPath()); } catch { /* best effort cleanup */ }
}

async function restoreSession() {
  if (!existsSync(sessionPath())) return;
  if (!safeStorage.isEncryptionAvailable()) return;
  try {
    const encoded = readFileSync(sessionPath(), 'utf8');
    const tokens = JSON.parse(safeStorage.decryptString(Buffer.from(encoded, 'base64'))) as { access_token: string; refresh_token: string };
    const supabase = getClient();
    const { data, error } = await supabase.auth.setSession(tokens);
    if (error || !data.session || !data.user) { clearSession(); return; }
    const { data: profile } = await supabase.from('developer_profiles').select('id, display_name, is_active').eq('id', data.user.id).maybeSingle();
    if (!profile?.is_active) { await supabase.auth.signOut(); clearSession(); return; }
    currentSession = data.session;
    currentUser = data.user;
  } catch { clearSession(); }
}

async function authenticate(identifier: string, password: string) {
  const supabase = getClient();
  const normalizedIdentifier = identifier.trim();
  let data: { session: Session | null; user: User | null } = { session: null, user: null };
  let error: { message?: string } | null = null;
  if (normalizedIdentifier.includes('@')) {
    const result = await supabase.auth.signInWithPassword({ email: normalizedIdentifier, password });
    data = result.data;
    error = result.error;
  } else {
    const config = readConfig();
    if (!config) throw new Error('Configure the Supabase database before signing in.');
    const key = decryptKey(config);
    const response = await fetch(`${config.projectUrl}/functions/v1/developer-login`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: normalizedIdentifier, password }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string; session?: Session; user?: User };
    if (!response.ok) {
      if (response.status === 404) throw new Error('Username sign-in is not enabled on this database yet.');
      if (response.status === 401) throw new Error('The username or password is incorrect.');
      if (response.status >= 500) throw new Error('The username sign-in service is temporarily unavailable. Please try again later.');
      throw new Error(body.error || 'We could not sign you in. Please check your details and try again.');
    }
    if (!body.session || !body.user) throw new Error('We could not complete sign-in. Please try again.');
    data = { session: body.session, user: body.user };
  }
  if (error || !data.user || !data.session) throw new Error(error?.message || 'Unable to sign in.');
  if (!currentSession || currentSession.access_token !== data.session.access_token) {
    const { error: sessionError } = await supabase.auth.setSession(data.session);
    if (sessionError) throw new Error('We could not complete your secure sign-in session. Please try again.');
  }
  const { data: profile, error: profileError } = await supabase.from('developer_profiles').select('id, display_name, is_active').eq('id', data.user.id).maybeSingle();
    if (profileError) {
      if (profileError.message.toLowerCase().includes('developer_profiles') || profileError.message.toLowerCase().includes('schema cache')) {
        throw new Error('The Developer Console database is not initialized yet. Apply the Developer Console migrations, then try again.');
      }
      throw new Error('We could not verify your developer access. Please try again.');
    }
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    throw new Error('This account is not authorized for the Developer Console.');
  }
  currentUser = data.user;
  currentSession = data.session;
  writeEncryptedSession(data.session);
  return { user: { id: data.user.id, email: data.user.email, displayName: profile.display_name } };
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({ version: APP_VERSION }));
  ipcMain.handle('config:get', () => publicConfig());
  ipcMain.handle('config:test', (_event, payload: { projectUrl: string; publishableKey: string }) => testConnection(payload.projectUrl, payload.publishableKey));
  ipcMain.handle('config:save', async (_event, payload: { projectUrl: string; publishableKey: string }) => {
    await testConnection(payload.projectUrl, payload.publishableKey);
    return saveConfig(payload.projectUrl, payload.publishableKey);
  });
  ipcMain.handle('auth:sign-in', async (_event, payload: { identifier: string; password: string }) => {
    try {
      return await authenticate(payload.identifier, payload.password);
    } catch (error) {
      throw new Error(friendlyAuthError(error));
    }
  });
  ipcMain.handle('auth:sign-out', async () => { if (client) await client.auth.signOut(); clearSession(); return { ok: true }; });
  ipcMain.handle('auth:session', () => currentUser ? { authenticated: true, user: { id: currentUser.id, email: currentUser.email } } : { authenticated: false });
  ipcMain.handle('auth:reset-password', async (_event, email: string) => {
    const supabase = getClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error) throw new Error(error.message);
    return { ok: true };
  });
  ipcMain.handle('dashboard:load', (_event, filters: DashboardFilters) => loadDashboard(getClient(), filters));
  ipcMain.handle('companies:list', (_event, filters: CompanyFilters) => loadCompanies(getClient(), filters));
  ipcMain.handle('installations:list', (_event, filters: InstallationFilters) => loadInstallations(getClient(), filters));
  ipcMain.handle('installations:details', (_event, id: string) => loadInstallationDetails(getClient(), id));
  ipcMain.handle('feedback:list', (_event, filters: FeedbackFilters) => loadFeedback(getClient(), filters));
  ipcMain.handle('feedback:details', (_event, id: string) => loadFeedbackDetails(getClient(), id));
  ipcMain.handle('feedback:update', (_event, payload: { id: string; update: { status?: string; priority?: string; resolutionSummary?: string; fixedVersion?: string; workaround?: string; reason?: string } }) => updateFeedback(getClient(), payload.id, payload.update));
  ipcMain.handle('feedback:add-note', (_event, payload: { id: string; note: string }) => addFeedbackNote(getClient(), payload.id, payload.note));
  ipcMain.handle('feedback:add-message', (_event, payload: { id: string; message: string }) => addFeedbackMessage(getClient(), payload.id, payload.message));
  ipcMain.handle('enrollment:list', () => listEnrollmentTokens(getClient()));
  ipcMain.handle('enrollment:create', (_event, payload: CreateEnrollmentToken) => createEnrollmentToken(getClient(), payload));
  ipcMain.handle('enrollment:revoke', (_event, id: string) => revokeEnrollmentToken(getClient(), id));
  ipcMain.handle('shell:open-external', (_event, url: string) => shell.openExternal(url));
}

function createWindow() {
  mainWindow = new BrowserWindow({ width: 1440, height: 900, minWidth: 1120, minHeight: 720, title: 'Yenkasa Developer Console', icon: app.isPackaged ? join(process.resourcesPath, 'branding/logo.png') : join(app.getAppPath(), 'src/renderer/public/branding/logo.png'), webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  if (process.env.ELECTRON_RENDERER_URL) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => { if (process.platform === 'darwin') app.dock?.setIcon(app.isPackaged ? join(process.resourcesPath, 'branding/logo.png') : join(app.getAppPath(), 'src/renderer/public/branding/logo.png')); registerIpc(); await restoreSession(); createWindow(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); }); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
