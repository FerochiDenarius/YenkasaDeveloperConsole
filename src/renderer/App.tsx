import { SettingsView, usePreferences, type Preferences } from './SettingsView';
import { ApplicationsView } from './ApplicationsView';
import { FormEvent, useEffect, useState } from 'react';
import { Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardData, DashboardFilters, DateRange } from '../shared/dashboard';
import type { CompaniesPage, CompanyFilters } from '../shared/companies';
import { InstallationsView } from './InstallationsView';
import { EnrollmentTokensView } from './EnrollmentTokensView';
import { FeedbackView } from './FeedbackView';
import { VersionsView } from './VersionsView';

type Config = { configured: boolean; projectUrl?: string; savedAt?: string };
type User = { id: string; email?: string; displayName?: string };

function userFacingError(value: unknown, fallback: string): string {
  const raw = value instanceof Error ? value.message : String(value || '');
  const remoteError = raw.match(/Error invoking remote method '[^']+': Error:\s*(.*)$/s);
  return (remoteError?.[1] || raw).replace(/^Error:\s*/i, '').trim() || fallback;
}

function Icon({ name }: { name: 'cube' | 'chat' | 'alert' | 'building' | 'mail' | 'lock' | 'eye' | 'arrow' | 'shield' | 'settings' | 'logout' }) {
  const paths: Record<string, JSX.Element> = {
    cube: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.3 7.5 7.7 4.3 7.7-4.3M12 12v9"/></>,
    chat: <><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2h9A3.5 3.5 0 0 1 20 5.5v5a3.5 3.5 0 0 1-3.5 3.5H12l-4.5 4v-4.1A3.5 3.5 0 0 1 4 10.5v-5Z"/><path d="M8 7.8h.01M12 7.8h.01M16 7.8h.01"/></>,
    alert: <><path d="M12 3 2.7 19a1.5 1.5 0 0 0 1.3 2.2h16a1.5 1.5 0 0 0 1.3-2.2L12 3Z"/><path d="M12 8v5M12 17h.01"/></>,
    building: <><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
    lock: <><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/></>,
    eye: <><path d="M2.5 12s3.2-5 9.5-5 9.5 5 9.5 5-3.2 5-9.5 5-9.5-5-9.5-5Z"/><circle cx="12" cy="12" r="2"/></>,
    arrow: <><path d="M5 12h13M13 6l6 6-6 6"/></>,
    shield: <><path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.1h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1A1.7 1.7 0 0 0 8 15a1.7 1.7 0 0 0-1.6-1H6v-2.6h.4A1.7 1.7 0 0 0 8 10a1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V5h2.6v.4a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.1V14h-.1a1.7 1.7 0 0 0-1.6 1Z"/></>,
    logout: <><path d="M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M14 8l4 4-4 4M18 12H8"/></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function BrandMark({ small = false }: { small?: boolean }) { return <div className={`brand-mark ${small ? 'small' : ''}`}><img src="./branding/logo.png" alt="YK Dev Console" /></div>; }

function ConfigDialog({ config, onClose, onSaved }: { config: Config; onClose: () => void; onSaved: (config: Config) => void }) {
  const [url, setUrl] = useState(config.projectUrl || '');
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true); setStatus('Testing Supabase connection…');
    try { await window.developerConsole.testConfig({ projectUrl: url, publishableKey: key }); setStatus('Connection verified.'); }
    catch (error) { setStatus(userFacingError(error, 'Connection failed.')); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setStatus('Validating and saving securely…');
    try { const saved = await window.developerConsole.saveConfig({ projectUrl: url, publishableKey: key }); onSaved(saved); setStatus('Saved securely.'); }
    catch (error) { setStatus(userFacingError(error, 'Unable to save configuration.')); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><section className="config-dialog" role="dialog" aria-modal="true" aria-labelledby="config-title">
    <div className="dialog-heading"><div><span className="eyebrow">Connection setup</span><h2 id="config-title">Configure Supabase</h2><p>Use the project URL and publishable key from your dedicated developer database.</p></div><button className="icon-button" onClick={onClose} disabled={busy} aria-label="Close">×</button></div>
    <label>Supabase Project URL<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-project.supabase.co" /></label>
    <label>Publishable / anon key<input value={key} onChange={e => setKey(e.target.value)} placeholder="Paste the publishable key" type="password" /></label>
    <div className="security-note"><Icon name="shield" /><span>Credentials are encrypted with the operating-system credential store and used only by the trusted Electron process.</span></div>
    {status && <p className={`status-line ${status.includes('verified') || status.includes('Saved') ? 'success' : 'error'}`}>{status}</p>}
    <div className="dialog-actions"><button className="button secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="button secondary" onClick={test} disabled={busy || !url || !key}>Test Connection</button><button className="button primary" onClick={save} disabled={busy || !url || !key}>Save Configuration</button></div>
  </section></div>;
}

function Login({ config, onConfigure, onLoggedIn }: { config: Config; onConfigure: () => void; onLoggedIn: (user: User) => void }) {
  const [identifier, setIdentifier] = useState(localStorage.getItem('yenkasa-developer-identifier') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(Boolean(identifier));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [version, setVersion] = useState('v0.1.1');
  useEffect(() => { window.developerConsole.appInfo().then(info => setVersion(`v${info.version}`)); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!identifier.trim() || !password) { setError('Enter your developer username or email and password.'); return; }
    if (remember) localStorage.setItem('yenkasa-developer-identifier', identifier.trim()); else localStorage.removeItem('yenkasa-developer-identifier');
    setBusy(true);
    try { const result = await window.developerConsole.signIn({ identifier, password }); onLoggedIn(result.user); }
    catch (caught) { setError(userFacingError(caught, 'Sign in failed.')); }
    finally { setBusy(false); }
  }
  async function reset() {
    if (!identifier.trim() || !identifier.includes('@')) { setResetMessage('Enter your developer email address to request a reset link.'); return; }
    try { await window.developerConsole.resetPassword(identifier); setResetMessage('If the account exists, a reset email has been sent.'); }
    catch (caught) { setResetMessage(userFacingError(caught, 'Unable to send reset email.')); }
  }
  return <main className="login-page"><section className="brand-panel"><div className="brand-lockup"><BrandMark /><div><h1>Yenkasa<br />Developer Console</h1><p>Feedback &amp; Diagnostics Platform</p></div></div><div className="feature-list"><Feature icon="chat" title="Monitor Feedback" text="View user feedback, bug reports and feature requests from all Yenkasa applications." /><Feature icon="alert" title="Track System Errors" text="Analyze application errors and recurring issues across all companies and installations." /><Feature icon="building" title="Manage Installations" text="See registered companies, branches, devices and application versions." /></div><div className="console-art"><div className="art-screen"><div /><div /><div className="art-bars"><i /><i /><i /><i /></div></div></div></section><section className="login-panel"><div className="login-card"><div className="card-brand"><BrandMark small /><span>Yenkasa Developer Console</span></div><h2>Sign In</h2><p className="card-subtitle">Access the developer dashboard to monitor feedback, errors and application usage.</p><form onSubmit={submit}><label>Username or Email<div className="input-wrap"><Icon name="mail" /><input type="text" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="Enter your username or email" autoComplete="username" /></div></label><label>Password<div className="input-wrap"><Icon name="lock" /><input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" /><button type="button" className="input-action" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}><Icon name="eye" /></button></div></label><div className="form-row"><label className="checkbox-label"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /><span>Remember username</span></label><button type="button" className="text-button" onClick={() => setResetOpen(true)}>Forgot password?</button></div>{error && <div className="form-error">{error}</div>}<button className="button sign-in-button" type="submit" disabled={busy || !config.configured}><span>{busy ? 'Signing in…' : 'Sign In'}</span><Icon name="arrow" /></button></form><div className="access-note"><Icon name="shield" /><span>Developer Access Only</span></div><p className="product-note">Monitors YenkasaBuildersStock and YenkasaBusinessSuite</p><div className="login-tools"><button onClick={onConfigure}><Icon name="settings" />Database Configuration</button><span className={`connection-dot ${config.configured ? 'online' : ''}`}><i />{config.configured ? 'Database configured' : 'Database not configured'}</span></div></div><span className="version">{version}</span></section>{resetOpen && <div className="modal-backdrop"><section className="reset-dialog"><h3>Reset developer password</h3><p>We’ll send a reset link through Supabase Auth.</p><input value={identifier} onChange={e => setIdentifier(e.target.value)} type="email" placeholder="Developer email" />{resetMessage && <p className="status-line">{resetMessage}</p>}<div className="dialog-actions"><button className="button secondary" onClick={() => setResetOpen(false)}>Close</button><button className="button primary" onClick={reset}>Send reset link</button></div></section></div>}</main>;
}

function Feature({ icon, title, text }: { icon: 'chat' | 'alert' | 'building'; title: string; text: string }) { return <div className="feature"><div className="feature-icon"><Icon name={icon} /></div><div><h3>{title}</h3><p>{text}</p></div></div>; }

const navSections = [
  { label: 'MAIN MANAGEMENT', items: [['Dashboard', 'building'], ['Companies', 'building'], ['Installations & Devices', 'building'], ['Applications', 'cube']] },
  { label: 'FEEDBACK & DIAGNOSTICS', items: [['Feedback & Reports', 'chat'], ['System Errors', 'alert'], ['Bug Reports', 'alert'], ['Feature Requests', 'chat']] },
  { label: 'ADMINISTRATION', items: [['Analytics', 'building'], ['Application Versions', 'cube'], ['Enrollment Tokens', 'shield'], ['Settings', 'settings']] },
] as const;

function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(value)); }
function emptyDashboard(filters: DashboardFilters): DashboardData { return { filters, summary: { registeredCompanies: 0, installations: 0, totalFeedback: 0, systemErrors: 0, openIssues: 0, resolvedIssues: 0 }, trends: [], distribution: [], recentReports: [], applications: [], topCompanies: [], refreshedAt: new Date().toISOString() }; }

function DashboardView({ data, loading, error, filters, onRetry }: { data: DashboardData; loading: boolean; error: string; filters: DashboardFilters; onRetry: () => void }) {
  const cards = [['Registered Companies', data.summary.registeredCompanies, 'building', 'Unique companies'], ['Installations / Devices', data.summary.installations, 'building', 'Registered devices'], ['Total Feedback', data.summary.totalFeedback, 'chat', 'Reports received'], ['System Errors', data.summary.systemErrors, 'alert', 'Diagnostic reports'], ['Open Issues', data.summary.openIssues, 'alert', 'Unresolved reports'], ['Resolved Issues', data.summary.resolvedIssues, 'shield', 'Closed reports']] as const;
  const pieColors = ['#3d49df', '#f0a03b', '#22a66f', '#ef6470', '#8b72dd'];
  return <section className="dashboard-content"><div className="dashboard-heading"><div><span className="eyebrow">Overview</span><h1>Good morning, {data.applications.length ? 'Developer' : 'Developer'}</h1><p>Here is what is happening across your Yenkasa applications.</p></div><span className="refresh-time">{loading ? 'Refreshing…' : `Last refreshed ${new Date(data.refreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}</span></div>{error && <div className="connection-warning"><Icon name="alert" /><div><strong>Dashboard data unavailable</strong><span>{error}</span></div><button className="button secondary small-button" onClick={onRetry}>Retry</button></div>}<div className="summary-grid">{cards.map(([title, value, icon, caption]) => <div className="summary-card" key={title}><div className="summary-icon"><Icon name={icon as 'building'} /></div><div><span>{title}</span><strong>{value.toLocaleString()}</strong><small>{caption}</small></div></div>)}</div><div className="chart-grid"><div className="panel chart-panel"><div className="panel-heading"><div><h2>Feedback &amp; issue trends</h2><p>Reports received during the selected period</p></div><span className="legend"><i className="legend-blue" />Reports <i className="legend-red" />Errors</span></div>{data.trends.length ? <ResponsiveContainer width="100%" height={230}><LineChart data={data.trends}><XAxis dataKey="date" tickFormatter={formatDate} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} /><Tooltip labelFormatter={value => formatDate(String(value))} /><Line type="monotone" dataKey="totalReports" name="Reports" stroke="#3d49df" strokeWidth={3} dot={false} /><Line type="monotone" dataKey="systemErrors" name="Errors" stroke="#ef6470" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer> : <EmptyState text="No reports received in this period." />}</div><div className="panel chart-panel"><div className="panel-heading"><div><h2>Reports by type</h2><p>Filtered report distribution</p></div></div>{data.distribution.length ? <div className="donut-wrap"><ResponsiveContainer width="55%" height={210}><PieChart><Pie data={data.distribution} dataKey="count" nameKey="type" innerRadius={57} outerRadius={82} paddingAngle={3}>{data.distribution.map((entry, index) => <Cell key={entry.type} fill={pieColors[index % pieColors.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer><div className="donut-legend">{data.distribution.map((entry, index) => <div key={entry.type}><i style={{ background: pieColors[index % pieColors.length] }} /><span>{entry.type.replaceAll('_', ' ')}</span><strong>{entry.percentage}%</strong></div>)}</div></div> : <EmptyState text="No report categories yet." />}</div></div><div className="content-grid"><div className="panel table-panel"><div className="panel-heading"><div><h2>Recent reports</h2><p>Latest feedback and diagnostic submissions</p></div><button className="text-button" onClick={() => undefined}>View All</button></div>{data.recentReports.length ? <div className="reports-table"><div className="table-head"><span>Report</span><span>Application</span><span>Severity</span><span>Status</span></div>{data.recentReports.map(report => <div className="report-row" key={report.id}><div><strong>{report.title}</strong><small>{report.reference} · {report.companyName}</small></div><span>{report.applicationName}</span><b className={`severity ${report.severity.toLowerCase()}`}>{report.severity}</b><span className={`report-status ${report.status.toLowerCase()}`}>{report.status.replaceAll('_', ' ')}</span></div>)}</div> : <EmptyState text="No reports received yet." />}</div><div className="panel applications-panel"><div className="panel-heading"><div><h2>Registered applications</h2><p>Application health from diagnostics</p></div></div>{data.applications.length ? data.applications.map(app => <div className="application-row" key={app.id}><div className="app-symbol"><Icon name="cube" /></div><div><strong>{app.displayName}</strong><small>{app.latestVersion || 'Version not registered'} · {app.installations} installations</small></div><span className={`health ${app.health.toLowerCase().replace(' ', '-')}`}>{app.health}</span></div>) : <EmptyState text="No applications registered yet." />}</div></div><div className="panel companies-panel"><div className="panel-heading"><div><h2>Top companies by reports</h2><p>Highest report volume in this period</p></div><button className="text-button" onClick={() => undefined}>View Companies</button></div>{data.topCompanies.length ? data.topCompanies.map(company => <div className="company-row" key={company.id}><div className="company-rank">{company.companyName.slice(0, 1).toUpperCase()}</div><strong>{company.companyName}</strong><span>{company.totalReports} reports</span><b>{company.unresolvedReports} unresolved</b></div>) : <EmptyState text="No companies registered yet." />}</div></section>;
}

function EmptyState({ text }: { text: string }) { return <div className="empty-state"><span>{text}</span></div>; }

function CompaniesView() {
  const [filters, setFilters] = useState<CompanyFilters>({ search: '', applicationKey: 'all', status: 'all', page: 1, pageSize: 8 });
  const [data, setData] = useState<CompaniesPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async (next = filters) => { setLoading(true); setError(''); try { setData(await window.developerConsole.loadCompanies(next)); } catch (caught) { setError(userFacingError(caught, 'Unable to load companies.')); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [filters.search, filters.applicationKey, filters.status, filters.page]);
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / filters.pageSize));
  return <section className="dashboard-content"><div className="dashboard-heading"><div><span className="eyebrow">Main Management</span><h1>Registered Companies</h1><p>Companies registered by Yenkasa applications</p></div><button className="button secondary small-button" onClick={() => load()} disabled={loading}>↻ Refresh</button></div>{error && <div className="connection-warning"><Icon name="alert" /><div><strong>Company data unavailable</strong><span>{error}</span></div><button className="button secondary small-button" onClick={() => load()}>Retry</button></div>}<div className="summary-grid company-summary"><div className="summary-card"><div className="summary-icon"><Icon name="building" /></div><div><span>Total Companies</span><strong>{data?.stats.totalCompanies || 0}</strong><small>Filtered records</small></div></div><div className="summary-card"><div className="summary-icon"><Icon name="shield" /></div><div><span>Recently Seen</span><strong>{data?.stats.activeCompanies || 0}</strong><small>Seen in 24 hours</small></div></div><div className="summary-card"><div className="summary-icon"><Icon name="building" /></div><div><span>Registered Branches</span><strong>{data?.stats.branches || 0}</strong><small>Across filtered companies</small></div></div><div className="summary-card"><div className="summary-icon"><Icon name="building" /></div><div><span>Installations</span><strong>{data?.stats.installations || 0}</strong><small>Registered devices</small></div></div></div><div className="panel companies-page-panel"><div className="company-filters"><input value={filters.search} onChange={e => setFilters(v => ({ ...v, search: e.target.value, page: 1 }))} placeholder="Search companies…" /><select value={filters.applicationKey} onChange={e => setFilters(v => ({ ...v, applicationKey: e.target.value, page: 1 }))}><option value="all">All Applications</option><option value="yenkasa-builders-stock">YenkasaBuildersStock</option><option value="yenkasa-business-suite">YenkasaBusinessSuite</option></select><select value={filters.status} onChange={e => setFilters(v => ({ ...v, status: e.target.value, page: 1 }))}><option value="all">All Connectivity</option><option value="RECENTLY_SEEN">Recently Seen</option><option value="LAST_SEEN">Last Seen</option><option value="UNKNOWN">Unknown</option></select></div>{loading && !data ? <EmptyState text="Loading companies…" /> : data?.rows.length ? <><div className="company-table"><div className="company-table-head"><span>Company</span><span>Application</span><span>Branches</span><span>Installations</span><span>Reports</span><span>Last communication</span><span>Status</span><span>Action</span></div>{data.rows.map(company => <div className="company-table-row" key={company.id}><div><strong>{company.companyName}</strong><small>{company.companyKey}</small></div><span>{company.applications.map(app => app.displayName).join(', ') || 'Unknown'}</span><span>{company.branches}</span><span>{company.installations}</span><span>{company.feedback}</span><span>{company.lastSeenAt ? new Date(company.lastSeenAt).toLocaleString() : 'Unknown'}</span><b className={`health ${company.connectivityStatus.toLowerCase()}`}>{company.connectivityStatus.replace('_', ' ')}</b><button className="button secondary table-button" onClick={() => undefined}>View</button></div>)}</div><div className="pagination"><span>Showing {Math.min((filters.page - 1) * filters.pageSize + 1, data.total)}–{Math.min(filters.page * filters.pageSize, data.total)} of {data.total}</span><div><button className="button secondary table-button" disabled={filters.page <= 1} onClick={() => setFilters(v => ({ ...v, page: v.page - 1 }))}>‹</button><span>{filters.page} / {totalPages}</span><button className="button secondary table-button" disabled={filters.page >= totalPages} onClick={() => setFilters(v => ({ ...v, page: v.page + 1 }))}>›</button></div></div></> : <EmptyState text="No companies registered yet." />}</div></section>;
}

function ComingSoon({ title }: { title: string }) { return <section className="dashboard-content"><div className="coming-soon"><Icon name="cube" /><span className="eyebrow">Module</span><h1>{title}</h1><p>This area is planned for a future Developer Console phase.</p><span className="coming-badge">Coming Soon</span></div></section>; }

function Shell({ user, onLogout, prefs, setPrefs, config, onConfigure }: { user: User; onLogout: () => void; prefs: Preferences; setPrefs: (p: Preferences) => void; config: Config; onConfigure:()=>void }) {
  const [active, setActive] = useState<string>(prefs.startup);
  const [collapsed, setCollapsed] = useState(prefs.collapsed);
  const [applicationKey, setApplicationKey] = useState('all');
  const [range, setRange] = useState<DateRange>('30d');
  const [data, setData] = useState<DashboardData>(emptyDashboard({ applicationKey: 'all', range: '30d' }));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => { setLoading(true); setError(''); try { const result = await window.developerConsole.loadDashboard({ applicationKey, range }); setData(result); } catch (caught) { setError(userFacingError(caught, 'Connection failed.')); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [applicationKey, range]);
  return <main className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}><aside className="sidebar"><div className="sidebar-brand"><BrandMark small /><div><strong>Yenkasa</strong><span>Developer Console</span></div></div><nav>{navSections.map(section => <div className="nav-section" key={section.label}><span>{section.label}</span>{section.items.map(([label, icon]) => <button key={label} title={label} aria-label={label} aria-current={active === label ? "page" : undefined} className={active === label ? 'active' : ''} onClick={() => setActive(label)}><Icon name={icon as 'building'} /><span className="nav-label">{label}</span></button>)}</div>)}</nav><div className="sidebar-account"><div className="avatar">{(user.displayName || user.email || 'D').slice(0, 1).toUpperCase()}</div><div><strong>{user.displayName || 'Developer'}</strong><span>Developer</span></div><button onClick={onLogout} aria-label="Log out"><Icon name="logout" /></button></div></aside><div className="app-main"><header className="dashboard-header"><button className="button secondary small-button sidebar-toggle" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)}>☰</button><div className="header-title"><span className="header-kicker">Yenkasa Developer Console</span><h2>{active}</h2></div><button className="button secondary small-button" title="Toggle light or dark theme" aria-label="Toggle light or dark theme" onClick={()=>setPrefs({...prefs,theme:document.documentElement.dataset.theme==="dark"?"light":"dark"})}>{prefs.theme==="system"?"◐ System":prefs.theme==="dark"?"☾ Dark":"☀ Light"}</button>{active === "Dashboard" && <div className="header-actions"><label className="compact-select">Application<select value={applicationKey} onChange={e => setApplicationKey(e.target.value)}><option value="all">All Applications</option>{data.applications.map(app => <option key={app.applicationKey} value={app.applicationKey}>{app.displayName}</option>)}</select></label><label className="compact-select">Period<select value={range} onChange={e => setRange(e.target.value as DateRange)}><option value="today">Today</option><option value="7d">Last 7 Days</option><option value="30d">Last 30 Days</option><option value="90d">Last 90 Days</option><option value="all">All Time</option></select></label><button className="refresh-button" onClick={load} disabled={loading} aria-label="Refresh dashboard">↻</button></div>}</header>{active === 'Dashboard' ? <DashboardView data={data} loading={loading} error={error} filters={{ applicationKey, range }} onRetry={load} /> : active === 'Companies' ? <CompaniesView /> : active === 'Applications' ? <ApplicationsView /> : active === 'Installations & Devices' ? <InstallationsView /> : active === 'Feedback & Reports' ? <FeedbackView key="all" /> : active === 'System Errors' ? <FeedbackView key="system" category="SYSTEM_ERROR" /> : active === 'Bug Reports' ? <FeedbackView key="bug" category="BUG" /> : active === 'Feature Requests' ? <FeedbackView key="feature" category="FEATURE_REQUEST" /> : active === 'Application Versions' ? <VersionsView /> : active === 'Settings' ? <SettingsView projectUrl={config.projectUrl} onConfigure={onConfigure} prefs={prefs} onChange={setPrefs} user={user} connected={loading?'Checking…':error?'Unavailable':'Connected'} onCheck={load} checking={loading} /> : active === 'Enrollment Tokens' ? <EnrollmentTokensView /> : <ComingSoon title={active} />}</div></main>;
}

export default function App() {
  const [prefs,setPrefs]=usePreferences();
  const [config, setConfig] = useState<Config>({ configured: false });
  const [showConfig, setShowConfig] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => { window.developerConsole.getConfig().then(value => { setConfig(value); if (!value.configured) setShowConfig(true); }); window.developerConsole.session().then(value => { if (value.authenticated && value.user) setUser(value.user); }); }, []);
  if (user) return <><Shell config={config} onConfigure={()=>setShowConfig(true)} prefs={prefs} setPrefs={setPrefs} user={user} onLogout={async () => { await window.developerConsole.signOut(); setUser(null); }} />{showConfig && <ConfigDialog config={config} onClose={()=>setShowConfig(false)} onSaved={value=>{setConfig(value);setShowConfig(false);setUser(null);}} />}</>;
  return <><Login config={config} onConfigure={() => setShowConfig(true)} onLoggedIn={setUser} />{showConfig && <ConfigDialog config={config} onClose={() => setShowConfig(false)} onSaved={value => { setConfig(value); setShowConfig(false); }} />}</>;
}
