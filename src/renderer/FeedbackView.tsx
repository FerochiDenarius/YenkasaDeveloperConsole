import { useEffect, useRef, useState } from 'react';
import type { FeedbackDetails, FeedbackFilters, FeedbackPage } from '../shared/feedback';

const initialFilters: FeedbackFilters = { search: '', applicationKey: 'all', companyId: 'all', branchId: 'all', category: 'all', priority: 'all', status: 'all', page: 1, pageSize: 8 };
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
const friendly = (error: unknown, fallback: string) => { const raw = error instanceof Error ? error.message : String(error || ''); const remote = raw.match(/Error invoking remote method '[^']+': Error:\s*(.*)$/s); return (remote?.[1] || raw).replace(/^Error:\s*/i, '').trim() || fallback; };

export function FeedbackView({ category = 'all' }: { category?: 'all' | 'SYSTEM_ERROR' | 'BUG' | 'FEATURE_REQUEST' }) {
  const title = category === 'SYSTEM_ERROR' ? 'System Errors' : category === 'BUG' ? 'Bug Reports' : category === 'FEATURE_REQUEST' ? 'Feature Requests' : 'Feedback & Reports';
  const description = category === 'SYSTEM_ERROR' ? 'Investigate application diagnostics classified as system errors.' : category === 'BUG' ? 'Review reported software defects and manage customer resolutions.' : category === 'FEATURE_REQUEST' ? 'Review requested improvements and track their progress.' : 'Manage customer feedback, bug reports, feature requests and system reports.';
  const [filters, setFilters] = useState<FeedbackFilters>({ ...initialFilters, category });
  const request = useRef(0);
  const [data, setData] = useState<FeedbackPage | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async (next = filters) => { const id = ++request.current; setLoading(true); setError(''); try { const result = await window.developerConsole.loadFeedback(next); if (id === request.current) setData(result); } catch (caught) { if (id === request.current) { setData(null); setError(friendly(caught, 'Unable to load feedback reports.')); } } finally { if (id === request.current) setLoading(false); } };
  useEffect(() => { void load(); return () => { request.current++; }; }, [filters.search, filters.applicationKey, filters.category, filters.priority, filters.status, filters.page]);
  if (selected) return <FeedbackDetailsView id={selected} onBack={() => { setSelected(null); void load(); }} />;
  const stats = data?.stats;
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / filters.pageSize));
  return <section className="dashboard-content feedback-view">
    <div className="dashboard-heading"><div><span className="eyebrow">Feedback &amp; Diagnostics</span><h1>{title}</h1><p>{description}</p></div><button className="button secondary small-button" onClick={() => void load()} disabled={loading}>↻ Refresh</button></div>
    {error && <div className="connection-warning"><span>!</span><div><strong>Feedback data unavailable</strong><span>{error}</span></div><button className="button secondary small-button" onClick={() => void load()}>Retry</button></div>}
    <div className="summary-grid feedback-summary"><Stat title="Total Reports" value={stats?.total || 0} tone="blue" /><Stat title="New Reports" value={stats?.new || 0} tone="blue" /><Stat title="Open Issues" value={stats?.open || 0} tone="red" /><Stat title="In Progress" value={stats?.inProgress || 0} tone="orange" /><Stat title="Resolved" value={stats?.resolved || 0} tone="green" /><Stat title="Critical Issues" value={stats?.critical || 0} tone="red" /></div>
    {category === 'all' && <div className="feedback-tabs"><button className={filters.category === 'all' ? 'active' : ''} onClick={() => setFilters(v => ({ ...v, category: 'all', page: 1 }))}>All Reports <b>{stats?.total || 0}</b></button>{[['GENERAL_FEEDBACK','General Feedback'],['BUG','Bug Reports'],['FEATURE_REQUEST','Feature Requests'],['SYSTEM_ERROR','System Errors'],['PERFORMANCE','Performance Issues']].map(([value, text]) => <button key={value} className={filters.category === value ? 'active' : ''} onClick={() => setFilters(v => ({ ...v, category: value, page: 1 }))}>{text}</button>)}</div>}
    <div className="panel feedback-panel"><div className="feedback-filters"><input value={filters.search} onChange={e => setFilters(v => ({ ...v, search: e.target.value, page: 1 }))} placeholder="Search reports…" /><select value={filters.applicationKey} onChange={e => setFilters(v => ({ ...v, applicationKey: e.target.value, page: 1 }))}><option value="all">All Applications</option><option value="yenkasa-builders-stock">YenkasaBuildersStock</option><option value="yenkasa-business-suite">YenkasaBusinessSuite</option></select><select value={filters.priority} onChange={e => setFilters(v => ({ ...v, priority: e.target.value, page: 1 }))}><option value="all">All Priorities</option>{['CRITICAL','HIGH','MEDIUM','LOW'].map(value => <option key={value} value={value}>{label(value)}</option>)}</select><select value={filters.status} onChange={e => setFilters(v => ({ ...v, status: e.target.value, page: 1 }))}><option value="all">All Statuses</option>{['NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','RESOLVED','CLOSED','REOPENED'].map(value => <option key={value} value={value}>{label(value)}</option>)}</select></div>
      {loading ? <div className="empty-state">Loading reports…</div> : data?.rows.length ? <><div className="feedback-table"><div className="feedback-table-head"><span>{category === 'SYSTEM_ERROR' ? 'Error / Diagnostic' : category === 'BUG' ? 'Reported defect' : 'Report'}</span><span>Application</span><span>Company</span><span>Priority</span><span>Status</span><span>Submitted</span><span>Action</span></div>{data.rows.map(row => <div className="feedback-table-row" key={row.id}><div><strong>{row.title}</strong><small>{row.reference} · {row.description.slice(0, 80)}</small>{category === 'SYSTEM_ERROR' && <small>{row.errorCode || 'No error code'} · {row.applicationModule || 'Unknown module'}</small>}</div><span>{row.applicationName}<small>{row.applicationVersion || 'Version unknown'}</small></span><span>{row.companyName}<small>{row.branchName}</small></span><b className={`severity ${row.priority.toLowerCase()}`}>{label(row.priority)}</b><span className={`report-status ${row.status.toLowerCase()}`}>{label(row.status)}</span><span>{new Date(row.submittedAt).toLocaleString()}</span><button className="button secondary table-button" onClick={() => setSelected(row.id)}>View</button></div>)}</div><div className="pagination"><span>Showing {Math.min((filters.page - 1) * filters.pageSize + 1, data.total)}–{Math.min(filters.page * filters.pageSize, data.total)} of {data.total}</span><div><button className="button secondary table-button" disabled={filters.page <= 1} onClick={() => setFilters(v => ({ ...v, page: v.page - 1 }))}>‹</button><span>{filters.page} / {totalPages}</span><button className="button secondary table-button" disabled={filters.page >= totalPages} onClick={() => setFilters(v => ({ ...v, page: v.page + 1 }))}>›</button></div></div></> : <div className="empty-state">{error ? 'Unable to load reports.' : 'No matching reports.'}</div>}
    </div>
  </section>;
}

function Stat({ title, value, tone }: { title: string; value: number; tone: string }) { return <div className={`summary-card feedback-stat ${tone}`}><div className="summary-icon">{tone === 'green' ? '✓' : tone === 'red' ? '!' : tone === 'orange' ? '◷' : '▣'}</div><div><span>{title}</span><strong>{value.toLocaleString()}</strong><small>Filtered records</small></div></div>; }

function FeedbackDetailsView({ id, onBack }: { id: string; onBack: () => void }) {
  const [data, setData] = useState<FeedbackDetails | null>(null); const [error, setError] = useState(''); const [saving, setSaving] = useState(false); const [note, setNote] = useState(''); const [message, setMessage] = useState(''); const [status, setStatus] = useState(''); const [priority, setPriority] = useState('');
  const load = async () => { try { const result = await window.developerConsole.loadFeedbackDetails(id); setData(result); setStatus(result.report.status); setPriority(result.report.priority); } catch (caught) { setError(friendly(caught, 'Unable to load report details.')); } }; useEffect(() => { void load(); }, [id]);
  const saveUpdate = async () => { setSaving(true); setError(''); try { await window.developerConsole.updateFeedback({ id, update: { status, priority } }); await load(); } catch (caught) { setError(friendly(caught, 'Unable to update this report.')); } finally { setSaving(false); } };
  const saveNote = async () => { if (!note.trim()) return; setSaving(true); try { await window.developerConsole.addFeedbackNote({ id, note }); setNote(''); await load(); } catch (caught) { setError(friendly(caught, 'Unable to save the private note.')); } finally { setSaving(false); } };
  const sendMessage = async () => { if (!message.trim()) return; setSaving(true); try { await window.developerConsole.addFeedbackMessage({ id, message }); setMessage(''); await load(); } catch (caught) { setError(friendly(caught, 'Unable to send the response.')); } finally { setSaving(false); } };
  if (!data) return <section className="dashboard-content"><button className="button secondary small-button" onClick={onBack}>← Back to Reports</button><div className="empty-state">{error || 'Loading report details…'}</div></section>;
  const report = data.report; const device = report.deviceMetadata || {};
  return <section className="dashboard-content report-details-view"><button className="button secondary small-button" onClick={onBack}>← Back to Reports</button><div className="dashboard-heading"><div><span className="eyebrow">Report Details</span><h1>{report.title}</h1><p>{report.reference} · {label(report.category)}</p></div><span className={`report-status ${report.status.toLowerCase()}`}>{label(report.status)}</span></div>{error && <div className="connection-warning"><span>!</span><span>{error}</span></div>}<div className="detail-grid"><section className="panel detail-panel"><h2>Description</h2><p className="report-description">{report.description || 'No description supplied.'}</p><h2>Company &amp; user</h2><Detail label="Application" value={`${report.applicationName} ${report.applicationVersion || ''}`} /><Detail label="Company" value={report.companyName} /><Detail label="Branch" value={report.branchName} /><Detail label="Reporting user" value={report.reportingUserName || report.reportingUserId || 'Not provided'} /><Detail label="Role" value={report.reportingUserRole || 'Not provided'} /></section><section className="panel detail-panel"><h2>Manage report</h2><label className="form-field">Priority<select value={priority} onChange={e => setPriority(e.target.value)}>{['CRITICAL','HIGH','MEDIUM','LOW'].map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><label className="form-field">Status<select value={status} onChange={e => setStatus(e.target.value)}>{['NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','RESOLVED','CLOSED','REOPENED'].map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><button className="button primary" onClick={() => void saveUpdate()} disabled={saving}>Save report changes</button><h2>Device &amp; diagnostics</h2><Detail label="Hostname" value={String(device.hostname || 'Not available')} /><Detail label="Installation" value={String(device.installation_id || report.installationId || 'Not available')} /><Detail label="Module" value={report.applicationModule || 'Not provided'} /><Detail label="Error code" value={report.errorCode || 'Not provided'} /></section></div><section className="panel detail-panel" style={{ marginBottom: 20 }}>
  <h2>Attachments ({data.attachments.length})</h2>

  {data.attachments.length === 0 ? (
    <p>No attachments.</p>
  ) : (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
      gap: 16,
      marginTop: 16,
    }}>
      {data.attachments.map(item => (
        <div key={item.id} style={{
          border: '1px solid #dbe3ef',
          borderRadius: 12,
          padding: 12,
        }}>
          {item.signedUrl && item.contentType?.startsWith('image/') && (
            <img
              src={item.signedUrl}
              alt={item.fileName}
              style={{
                width: '100%',
                height: 220,
                objectFit: 'contain',
                background: '#f1f5f9',
                borderRadius: 8,
              }}
            />
          )}

          <p style={{ overflowWrap: 'anywhere' }}>
            <strong>{item.fileName}</strong>
          </p>

          <small>
            {item.contentType} - {(item.fileSize / 1024).toFixed(1)} KB
          </small>

          {item.accessError && (
            <p style={{ color: '#b91c1c' }}>
              {item.accessError}
            </p>
          )}

          <div style={{
            display: 'flex',
            gap: 12,
            marginTop: 12,
          }}>
            {item.signedUrl && (
              <a
                href={item.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                View image
              </a>
            )}

            {item.downloadUrl && (
              <a href={item.downloadUrl}>
                Download
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  )}
</section>
<div className="detail-grid"><section className="panel detail-panel"><h2>Conversation</h2>{data.messages.length ? data.messages.map(item => <div className="conversation-item" key={item.id}><strong>{item.authorName || item.authorType}</strong><small>{new Date(item.createdAt).toLocaleString()}</small><p>{item.message}</p></div>) : <div className="empty-state">No messages yet.</div>}<textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Write a response to the customer…" /><button className="button primary" onClick={() => void sendMessage()} disabled={saving || !message.trim()}>Send response</button></section><section className="panel detail-panel"><h2>Private developer notes</h2>{data.notes.length ? data.notes.map(item => <div className="conversation-item private" key={item.id}><small>{new Date(item.createdAt).toLocaleString()}</small><p>{item.note}</p></div>) : <div className="empty-state">No private notes yet.</div>}<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Only developers can see this note…" /><button className="button secondary" onClick={() => void saveNote()} disabled={saving || !note.trim()}>Add private note</button><h2>History</h2>{data.history.map(item => <div className="history-item" key={item.id}><small>{new Date(item.createdAt).toLocaleString()}</small><span>{label(item.previousStatus || 'Created')} → {label(item.newStatus)}</span></div>)}</section></div></section>;
}
function Detail({ label: title, value }: { label: string; value: string }) { return <div className="detail-row"><span>{title}</span><strong>{value}</strong></div>; }
