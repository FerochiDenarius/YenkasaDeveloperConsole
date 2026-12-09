import { useEffect, useState } from 'react';
import type { InstallationRow, InstallationsPage } from '../shared/installations';

export function VersionsView() {
  const [data, setData] = useState<InstallationsPage | null>(null);
  const [rows, setRows] = useState<InstallationRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [application, setApplication] = useState('all');
  const [status, setStatus] = useState('all');
  const [version, setVersion] = useState('all');
  const [page, setPage] = useState(1);
  useEffect(() => {
    let cancelled = false;
    setBusy(true); setError('');
    async function load() {
      const all: InstallationRow[] = [];
      let first: InstallationsPage | undefined;
      for (let p = 1; ; p++) {
        const result = await window.developerConsole.loadInstallations({ search: '', applicationKey: 'all', companyId: 'all', branchId: 'all', platform: 'all', version: 'all', connectivity: 'all', updateStatus: 'all', page: p, pageSize: 100 });
        if (cancelled) return;
        first ??= result;
        all.push(...result.rows);
        if (all.length >= result.total) break;
        if (!result.rows.length || p >= 1000) throw new Error('Registry changed or exceeded the monitoring limit. Refresh and retry.');
      }
      const unique = Array.from(new Map(all.map(row => [row.id, row])).values());
      if (unique.length !== first.total) throw new Error('Registry changed during loading. Refresh and retry.');
      setRows(unique); setData(first); setPage(1);
    }
    void load().catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [refresh]);
  const scoped = rows.filter(r => application === 'all' || r.applicationKey === application);
  const filtered = scoped.filter(r => (status === 'all' || r.updateStatus === status) && (version === 'all' || r.version === version) && [r.companyName,r.hostname,r.installationId,r.platform,r.version].join(' ').toLowerCase().includes(search.toLowerCase()));
  const counts = new Map<string, number>();
  scoped.forEach(r => { const key = r.applicationName + ' · ' + r.version; counts.set(key, (counts.get(key) || 0) + 1); });
  const apps = Array.from(new Map(rows.map(r => [r.applicationKey,r.applicationName])));
  const pages = Math.max(1, Math.ceil(filtered.length / 15));
  const currentPage = Math.min(page,pages);
  return <section className="dashboard-content versions-view">
    <div className="dashboard-heading"><div><span className="eyebrow">Release intelligence</span><h1>Application Versions</h1><p>Last reported installation versions across registered companies and devices.</p></div><button className="button secondary small-button" disabled={busy} onClick={() => setRefresh(v => v+1)}>{busy ? 'Loading…' : '↻ Refresh'}</button></div>
    {error && <div className="connection-warning" role="alert">{error} — displayed data may be stale.</div>}
    <p className="versions-note">Comparison uses the developer registry release records, not a live Update Server feed. Offline devices show their last reported version. {data && 'Last loaded: ' + new Date(data.refreshedAt).toLocaleString()}</p>
    <div className="summary-grid version-summary">{[['Installations',scoped.length],['Current',scoped.filter(r=>r.updateStatus==='CURRENT').length],['Outdated',scoped.filter(r=>r.updateStatus==='OUTDATED').length],['Unknown',scoped.filter(r=>r.updateStatus==='UNKNOWN').length]].map(([name,n])=><div className="summary-card" key={name}><div><span>{name}</span><strong>{data ? n : '—'}</strong></div></div>)}</div>
    <div className="panel versions-panel"><h2>Version distribution</h2>{Array.from(counts).sort((a,b)=>b[1]-a[1]).map(([name,n])=><div className="version-bar-row" key={name}><span>{name}</span><progress max={scoped.length} value={n}/><strong>{n}</strong></div>)}{!counts.size && <p>{busy?'Loading registry…':'No version records available.'}</p>}</div>
    <div className="panel versions-panel"><h2>Installation monitoring</h2><div className="version-filters"><input aria-label="Search installations" placeholder="Search company or device" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label="Application" value={application} onChange={e=>{setApplication(e.target.value);setVersion('all');setPage(1);}}><option value="all">All applications</option>{apps.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select><select aria-label="Version" value={version} onChange={e=>{setVersion(e.target.value);setPage(1);}}><option value="all">All versions</option>{Array.from(new Set(scoped.map(r=>r.version))).sort().map(v=><option key={v}>{v}</option>)}</select><select aria-label="Update status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="all">All statuses</option><option value="CURRENT">Current</option><option value="OUTDATED">Outdated</option><option value="UNKNOWN">Unknown</option></select></div>
    <div className="version-table-wrap"><table className="version-table"><thead><tr>{['Company / Device','Application','Platform','Installed','Update status','Last seen'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{filtered.slice((currentPage-1)*15,currentPage*15).map(r=><tr key={r.id}><td><strong>{r.companyName}</strong><small>{r.hostname}</small><small>{r.installationId}</small></td><td>{r.applicationName}</td><td>{r.platform}</td><td>{r.version}</td><td><span className={'update-status '+r.updateStatus.toLowerCase()}>{r.updateStatus}</span></td><td>{r.lastCommunicationAt ? new Date(r.lastCommunicationAt).toLocaleString() : 'Unknown'}<small>{r.connectivityStatus.replaceAll('_',' ').toLowerCase()}</small></td></tr>)}</tbody></table></div>
    {!filtered.length && <div className="empty-state">{busy?'Loading installations…':'No matching installations.'}</div>}<div className="pagination"><span>{filtered.length} matching installations</span><div><button className="button secondary table-button" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>‹</button>{currentPage} / {pages}<button className="button secondary table-button" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>›</button></div></div></div>
  </section>;
}
