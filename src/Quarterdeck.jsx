import React, { useEffect, useState } from 'react';
import { Activity, Anchor, Bell, Compass, RefreshCw, Settings, Users, X } from 'lucide-react';

const emptyBroadcast = () => ({ id: null, title: '', message: '', severity: 'info', active: true, startsAt: '', endsAt: '' });
const emptyMaintenance = () => ({ enabled: false, message: '', startsAt: '', endsAt: '' });
const localDate = value => { if (!value) return ''; const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 23); };
const serverDate = value => value ? new Date(value).toISOString() : null;
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The Quarterdeck could not complete that request. Try again.');
  return data;
}
function exportReport(report) {
  const rows = [['Source', 'Player opens', 'Reported errors'], ...report.sources.map(row => [row.server, row.playerOpens, row.reportedErrors])];
  const csv = rows.map(row => row.map(value => { const text = String(value ?? ''); return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"'; }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a'); link.href = url; link.download = 'grand-line-source-report.csv'; link.click(); URL.revokeObjectURL(url);
}

export default function Quarterdeck({ children, onClose, user }) {
  const [tab, setTab] = useState('overview'), [days, setDays] = useState('7'), [report, setReport] = useState(null);
  const [broadcasts, setBroadcasts] = useState([]), [draft, setDraft] = useState(emptyBroadcast), [maintenance, setMaintenance] = useState(emptyMaintenance);
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (tab === 'crew') return;
    let current = true; setLoading(true); setError(''); setMessage('');
    const path = tab === 'overview' ? '/api/admin/analytics?days=' + days : tab === 'broadcasts' ? '/api/admin/announcements' : '/api/admin/platform';
    request(path).then(data => {
      if (!current) return;
      if (tab === 'overview') {
        if (!data.summary || !data.accounts || !Array.isArray(data.sources) || !Array.isArray(data.timeline) || !Array.isArray(data.topTitles)) throw new Error('The voyage report is incomplete. Try again.');
        setReport(data);
      } else if (tab === 'broadcasts') {
        if (!Array.isArray(data.announcements)) throw new Error('The bulletin board response is incomplete. Try again.');
        setBroadcasts(data.announcements);
      } else {
        if (typeof data.maintenance?.enabled !== 'boolean' || typeof data.maintenance.message !== 'string') throw new Error('The Shipyard settings response is incomplete. Try again.');
        setMaintenance({ ...data.maintenance, startsAt: localDate(data.maintenance.startsAt), endsAt: localDate(data.maintenance.endsAt) });
      }
    }).catch(cause => { if (current) setError(cause.message); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [tab, days, refresh]);
  const editBroadcast = row => { setDraft({ ...row, startsAt: localDate(row.startsAt), endsAt: localDate(row.endsAt) }); setError(''); setMessage(''); };
  const saveBroadcast = async event => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const data = await request('/api/admin/announcements', { method: draft.id ? 'PATCH' : 'POST', body: JSON.stringify({ ...draft, startsAt: serverDate(draft.startsAt), endsAt: serverDate(draft.endsAt) }) });
      setBroadcasts(rows => [data.announcement, ...rows.filter(row => row.id !== data.announcement.id)]); setDraft(emptyBroadcast());
      setMessage(data.auditWarning || (draft.id ? 'Broadcast saved.' : 'Broadcast published.'));
    } catch (cause) { setError(cause.message); } finally { setSaving(false); }
  };
  const removeBroadcast = async row => {
    if (!window.confirm('Remove the broadcast “' + row.title + '”?')) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const data = await request('/api/admin/announcements', { method: 'DELETE', body: JSON.stringify({ id: row.id }) });
      setBroadcasts(rows => rows.filter(item => item.id !== row.id)); if (draft.id === row.id) setDraft(emptyBroadcast());
      setMessage(data.auditWarning || 'Broadcast removed.');
    } catch (cause) { setError(cause.message); } finally { setSaving(false); }
  };
  const saveMaintenance = async event => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const data = await request('/api/admin/platform', { method: 'PUT', body: JSON.stringify({ maintenance: { enabled: maintenance.enabled, message: maintenance.message, startsAt: serverDate(maintenance.startsAt), endsAt: serverDate(maintenance.endsAt) } }) });
      setMaintenance({ ...data.maintenance, startsAt: localDate(data.maintenance.startsAt), endsAt: localDate(data.maintenance.endsAt) });
      setMessage(data.auditWarning || 'Shipyard schedule saved.');
    } catch (cause) { setError(cause.message); } finally { setSaving(false); }
  };
  const numbers = report?.summary || {}, accounts = report?.accounts || {};
  return <section className="q-quarterdeck" aria-label="Captain’s Quarterdeck">
    <header className="q-quarterdeck-heading"><div><span className="q-quarterdeck-mark"><Anchor size={26} aria-hidden="true" /></span><div><h1>Captain’s Quarterdeck</h1><p>{user?.id ? user.id + ', ' : ''}keep the crew sailing and the stories flowing.</p></div></div><button type="button" className="q-secondary" onClick={onClose}><X size={17} aria-hidden="true" /> Back to browsing</button></header>
    <nav className="q-quarterdeck-tabs" aria-label="Quarterdeck sections">{[['overview', 'Voyage reports', Activity], ['crew', 'Crew', Users], ['broadcasts', 'Broadcasts', Bell], ['shipyard', 'Shipyard', Settings]].map(([key, label, Icon]) => <button type="button" key={key} className={tab === key ? 'active' : ''} aria-current={tab === key ? 'page' : undefined} onClick={() => { setTab(key); setError(''); setMessage(''); }}><Icon size={18} aria-hidden="true" /> {label}</button>)}</nav>
    {error && <div className="q-quarterdeck-notice is-error" role="alert"><p>{error}</p><button type="button" className="q-secondary" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Retry</button></div>}
    {message && <p className="q-quarterdeck-notice" role="status">{message}</p>}
    {tab === 'crew' ? <div className="q-quarterdeck-crew">{children}</div> : <>
      {loading && <p className="q-quarterdeck-loading" role="status">Gathering the ship’s records…</p>}
      {tab === 'overview' && <div className="q-quarterdeck-overview">
        <div className="q-quarterdeck-section-heading"><div><h2>Voyage reports</h2><p>Recorded app activity and crew presence.</p></div><label>Report window<select value={days} onChange={event => setDays(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label><button type="button" className="q-secondary" disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Refresh reports</button></div>
        <div className="q-quarterdeck-stats">{[['Crew accounts', accounts.total], ['Enabled accounts', accounts.enabled], ['Seen in last 90 seconds', accounts.online], ['Accounts seen in this window', accounts.active], ['App page opens', numbers.pageViews], ['Player opens', numbers.playerOpens], ['Provider play events', numbers.providerPlayEvents], ['Reported playback errors', numbers.reportedErrors]].map(([label, value]) => <div className="q-quarterdeck-stat" key={label}><span>{label}</span><strong>{report ? Number(value || 0).toLocaleString() : '—'}</strong></div>)}</div>
        <p className="q-quarterdeck-note">Page and player opens are app events. Provider play events can include resumes; they are not unique viewers or watch time. Error counts come from actual app failures or crew reports.</p>
        {report?.sample?.limited && <p className="q-quarterdeck-note" role="status">Activity totals below use the most recent {report.sample.rows.toLocaleString()} of {report.sample.total.toLocaleString()} events in this window. Crew counts remain complete.</p>}
        <section className="q-quarterdeck-ledger"><div className="q-quarterdeck-section-heading"><h2>Source log</h2><button type="button" className="q-secondary" disabled={!report} onClick={() => exportReport(report)}>Export source report</button></div><div className="q-quarterdeck-table-wrap"><table><thead><tr><th scope="col">Playback source</th><th scope="col">Player opens</th><th scope="col">Reported errors</th></tr></thead><tbody>{report?.sources?.length ? report.sources.map(row => <tr key={row.server}><th scope="row">{row.server}</th><td>{row.playerOpens}</td><td>{row.reportedErrors}</td></tr>) : <tr><td colSpan={3}>No source activity recorded yet.</td></tr>}</tbody></table></div></section>
        <section className="q-quarterdeck-ledger"><h2>Daily activity log</h2><p className="q-quarterdeck-note">Dates use UTC so reports share the same daily boundaries.</p><div className="q-quarterdeck-table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Player opens</th><th scope="col">Reported errors</th><th scope="col">Marked watched</th></tr></thead><tbody>{report?.timeline?.length ? report.timeline.map(row => <tr key={row.date}><th scope="row">{row.date}</th><td>{row.playerOpens}</td><td>{row.reportedErrors}</td><td>{row.manualCompletions}</td></tr>) : <tr><td colSpan={4}>The next voyage will appear here.</td></tr>}</tbody></table></div></section>
        <section className="q-quarterdeck-ledger"><h2>Most opened titles</h2>{report?.topTitles?.length ? <ol className="q-quarterdeck-title-list">{report.topTitles.map(row => <li key={row.key}><span>{row.key.startsWith("tv:")?"TV show":"Movie"} · {row.key.includes(":imdb:")?"IMDb":"TMDb"} {row.key.split(":").at(-1)}</span><strong>{row.opens} opens</strong></li>)}</ol> : <p>{report?"No titles have been opened in this reporting window.":"Title reports will appear when activity data loads."}</p>}</section>
      </div>}
      {tab === 'broadcasts' && <div className="q-quarterdeck-columns">
        <form className="q-quarterdeck-form" onSubmit={saveBroadcast}><h2>{draft.id ? 'Edit broadcast' : 'Send a crew broadcast'}</h2><p>Broadcasts appear on sign-in and browsing screens. Keep private account details out of them.</p><label>Broadcast title<input required maxLength={100} value={draft.title} onChange={event => setDraft(value => ({ ...value, title: event.target.value }))} /></label><label>Broadcast message<textarea aria-label="Broadcast message" required maxLength={1000} rows={4} value={draft.message} onChange={event => setDraft(value => ({ ...value, message: event.target.value }))} /></label><label>Broadcast type<select value={draft.severity} onChange={event => setDraft(value => ({ ...value, severity: event.target.value }))}><option value="info">Crew notice</option><option value="warning">Important warning</option><option value="success">Good news</option></select></label><div className="q-quarterdeck-date-grid"><label>Starts at<input type="datetime-local" step="0.001" value={draft.startsAt} onChange={event => setDraft(value => ({ ...value, startsAt: event.target.value }))} /></label><label>Ends at<input type="datetime-local" step="0.001" value={draft.endsAt} onChange={event => setDraft(value => ({ ...value, endsAt: event.target.value }))} /></label></div><small>Leave the start empty for now; leave the end empty until you remove or disable the broadcast.</small><label className="q-quarterdeck-check"><input type="checkbox" checked={draft.active} onChange={event => setDraft(value => ({ ...value, active: event.target.checked }))} /> Enable broadcast</label><div className="q-quarterdeck-actions"><button className="q-primary" disabled={saving || loading}>{saving ? 'Saving…' : draft.id ? 'Save broadcast' : 'Publish broadcast'}</button>{draft.id && <button type="button" className="q-secondary" onClick={() => setDraft(emptyBroadcast())}>Cancel editing</button>}</div></form>
        <section className="q-quarterdeck-ledger"><h2>Captain’s bulletin board</h2>{broadcasts.length ? broadcasts.map(row => <article className="q-quarterdeck-broadcast" key={row.id}><div><h3>{row.title}</h3><span>{row.active ? row.endsAt && Date.parse(row.endsAt) <= Date.now() ? 'Ended' : row.startsAt && Date.parse(row.startsAt) > Date.now() ? 'Scheduled' : 'Enabled' : 'Disabled'}</span></div><p>{row.message}</p><small>{row.startsAt ? 'From ' + new Date(row.startsAt).toLocaleString() : 'Starts immediately'}{row.endsAt ? ' until ' + new Date(row.endsAt).toLocaleString() : ''}</small><div className="q-quarterdeck-actions"><button type="button" className="q-secondary" disabled={saving} onClick={() => editBroadcast(row)}>Edit {row.title}</button><button type="button" className="q-secondary q-quarterdeck-danger" disabled={saving} onClick={() => removeBroadcast(row)}>Remove {row.title}</button></div></article>) : <p>No broadcasts yet. Announce a new voyage or a planned pause.</p>}</section>
      </div>}
      {tab === 'shipyard' && <div className="q-quarterdeck-columns"><form className="q-quarterdeck-form" onSubmit={saveMaintenance}><h2>Shipyard schedule</h2><p>Pause viewer access during maintenance. Captains can still sign in and use the Quarterdeck.</p><label className="q-quarterdeck-check"><input disabled={loading||saving} type="checkbox" checked={maintenance.enabled} onChange={event => setMaintenance(value => ({ ...value, enabled: event.target.checked }))} /> Enable scheduled maintenance</label><label>Crew message<textarea disabled={loading||saving} aria-label="Crew message" rows={4} maxLength={300} required={maintenance.enabled} value={maintenance.message} onChange={event => setMaintenance(value => ({ ...value, message: event.target.value }))} /></label><div className="q-quarterdeck-date-grid"><label>Maintenance starts at<input disabled={loading||saving} type="datetime-local" step="0.001" value={maintenance.startsAt} onChange={event => setMaintenance(value => ({ ...value, startsAt: event.target.value }))} /></label><label>Maintenance ends at<input disabled={loading||saving} type="datetime-local" step="0.001" value={maintenance.endsAt} onChange={event => setMaintenance(value => ({ ...value, endsAt: event.target.value }))} /></label></div><small>Dates use this browser’s local time. An empty start means now; an empty end keeps the pause active until a captain disables it.</small><button className="q-primary" disabled={saving || loading}>{saving ? 'Saving…' : 'Save Shipyard schedule'}</button></form><section className="q-quarterdeck-ledger"><Compass size={34} aria-hidden="true" /><h2>Keep a route back aboard</h2><p>Set a useful crew message and a realistic reopening time. Scheduled maintenance ends automatically at its saved end time.</p><p>Maintenance changes do not remove accounts, profiles, or saved titles. The audit log records who changes the schedule.</p>{maintenance.configured === false && <p role="status">Shipyard settings are not available in this environment yet.</p>}</section></div>}
    </>}
  </section>;
}
