import { useEffect, useState } from 'react';
import type { CompanyRow } from '../shared/companies';
import type { InstallationRow } from '../shared/installations';
import type { RegisteredApplication } from '../shared/dashboard';

function industryLabel(value?: string | null) {
  const raw = (value || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!raw) return 'Industry not reported';
  const aliases: Record<string,string> = { school: 'School Management', 'school management': 'School Management', education: 'School Management', 'block factory': 'Block Factory', 'block manufacturing': 'Block Factory', farm: 'Farming Industry', farming: 'Farming Industry', 'farms industry': 'Farming Industry', agriculture: 'Farming Industry', 'farming industry': 'Farming Industry', 'drinks and water': 'Drinks & Water', 'drinks & water': 'Drinks & Water' };
  return aliases[raw] || raw.replace(/\b\w/g, c => c.toUpperCase());
}
type Group = { key: string; name: string; product: string; companies: Map<string,CompanyRow>; devices: InstallationRow[] };
export function ApplicationsView() {
  const [companies,setCompanies] = useState<CompanyRow[]>([]);
  const [devices,setDevices] = useState<InstallationRow[]>([]);
  const [apps,setApps] = useState<RegisteredApplication[]>([]);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [selected,setSelected] = useState('');
  const [search,setSearch] = useState('');
  useEffect(() => {
    let cancelled = false;
    setBusy(true); setError('');
    async function load() {
      const cs: CompanyRow[] = [], ds: InstallationRow[] = [];
      const dashboard = await window.developerConsole.loadDashboard({applicationKey:'all',range:'all'});
      for(let p=1;;p++){
        const r=await window.developerConsole.loadCompanies({search:'',applicationKey:'all',status:'all',page:p,pageSize:100});
        if(cancelled)return; cs.push(...r.rows);
        if(cs.length>=r.total)break;
        if(!r.rows.length||p>=1000)throw new Error('Company registry incomplete. Refresh and retry.');
      }
      for(let p=1;;p++){
        const r=await window.developerConsole.loadInstallations({search:'',applicationKey:'all',companyId:'all',branchId:'all',platform:'all',version:'all',connectivity:'all',updateStatus:'all',page:p,pageSize:100});
        if(cancelled)return; ds.push(...r.rows);
        if(ds.length>=r.total)break;
        if(!r.rows.length||p>=1000)throw new Error('Installation registry incomplete. Refresh and retry.');
      }
      if(new Set(cs.map(c=>c.id)).size!==cs.length||new Set(ds.map(d=>d.id)).size!==ds.length)throw new Error('Registry changed during loading. Refresh and retry.');
      if(!cancelled){setCompanies(cs);setDevices(ds);setApps(dashboard.applications);}
    }
    void load().catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(!cancelled)setBusy(false);});
    return ()=>{cancelled=true;};
  },[refresh]);
  const groups=new Map<string,Group>();
  const byId=new Map(companies.map(c=>[c.id,c]));
  function group(key:string, name:string, company?:CompanyRow) {
    const label=key==='yenkasa-business-suite'?industryLabel(company?.industry):key==='yenkasa-builders-stock'?'Builders Stock':name;
    const id=key+'::'+label;
    let g=groups.get(id);
    if(!g){g={key:id,name:label,product:name,companies:new Map(),devices:[]};groups.set(id,g);}
    if(company)g.companies.set(company.id,company);
    return g;
  }
  companies.forEach(c=>c.applications.forEach(a=>group(a.applicationKey,a.displayName,c)));
  devices.forEach(d=>group(d.applicationKey,d.applicationName,d.companyId?byId.get(d.companyId):undefined).devices.push(d));
  apps.filter(a=>!Array.from(groups.values()).some(g=>g.key.startsWith(a.applicationKey+'::'))).forEach(a=>group(a.applicationKey,a.displayName));
  const list=Array.from(groups.values()).sort((a,b)=>b.companies.size-a.companies.size||a.name.localeCompare(b.name));
  const active=groups.get(selected);
  const visible=active?Array.from(active.companies.values()).filter(c=>[c.companyName,c.companyKey,c.industry].join(' ').toLowerCase().includes(search.toLowerCase())):[];
  return <section className="dashboard-content applications-view"><div className="dashboard-heading"><div><span className="eyebrow">Product adoption</span><h1>Applications &amp; Industries</h1><p>Registered products, company industries and installation activity.</p></div><button className="button secondary small-button" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>{busy?'Loading…':'↻ Refresh'}</button></div>
  {error&&<div className="connection-warning" role="alert">{error} — counts may be incomplete or stale.</div>}
  <p className="versions-note">Industry categories use company-reported industry metadata. Company counts are unique within each category; a company may use multiple products. Industry is not independently verified per device.</p>
  <div className="summary-grid version-summary">{[['Registered products',new Set(list.map(g=>g.key.split('::')[0])).size],['Product / industry groups',list.length],['Companies using products',new Set(list.flatMap(g=>Array.from(g.companies.keys()))).size],['Installations',devices.length]].map(([name,n])=><div className="summary-card" key={name}><div><span>{name}</span><strong>{busy&&!list.length?'—':n}</strong></div></div>)}</div>
  <div className="application-card-grid">{list.map(g=><button type="button" key={g.key} className={'panel application-category '+(selected===g.key?'selected':'')} aria-pressed={selected===g.key} onClick={()=>{setSelected(g.key);setSearch('');}}><span className="application-category-icon">▦</span><strong>{g.name}</strong><small>{g.product}</small><div className="application-metrics"><div><b>{g.companies.size}</b><small>Companies</small></div><div><b>{g.devices.length}</b><small>Installations</small></div></div><span className="application-link">View companies →</span></button>)}</div>
  {!list.length&&!busy&&!error&&<div className="empty-state">No registered applications found.</div>}
  {active&&<div className="panel versions-panel"><div className="dashboard-heading"><div><h2>{active.name} — Companies</h2><p>{active.companies.size} registered companies · {active.devices.length} installations</p></div><button className="button secondary small-button" onClick={()=>setSelected('')}>Close</button></div><div className="version-filters"><input aria-label="Search companies" placeholder="Search companies…" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="version-table-wrap"><table className="version-table"><thead><tr>{['Company','Industry','Devices in category','Reported versions','Last seen','Activation'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(c=>{const d=active.devices.filter(x=>x.companyId===c.id);const last=d.map(x=>x.lastCommunicationAt).filter((x):x is string=>Boolean(x)).sort().pop();return <tr key={c.id}><td><strong>{c.companyName}</strong><small>{c.companyKey}</small></td><td>{c.industry||'Not reported'}</td><td>{d.length}</td><td>{Array.from(new Set(d.map(x=>x.version))).join(', ')||'Unknown'}</td><td>{last?new Date(last).toLocaleString():'Unknown'}</td><td>{Array.from(new Set(d.map(x=>x.activationStatus))).join(', ')||'Unknown'}</td></tr>;})}</tbody></table></div>{!visible.length&&<div className="empty-state">No matching companies.</div>}{active.devices.some(d=>!d.companyId||!active.companies.has(d.companyId))&&<p className="versions-note">Some installations have no accessible company record and are included only in installation totals.</p>}</div>}
  </section>;
}
