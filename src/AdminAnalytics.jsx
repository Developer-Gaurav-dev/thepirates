import React, { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Clock3, Globe2, MapPin, Monitor, RefreshCw, Smartphone } from 'lucide-react';

const hours = seconds => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  if (value < 60) return value + 's';
  const mins = Math.floor(value / 60);
  return mins < 60 ? mins + 'm' : Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm';
};
const dateLabel = value => value ? new Date(value).toLocaleString() : 'Unknown';
const dayKey = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export default function AdminAnalytics() {
  const [data, setData] = useState({ members: [], logins: [], viewing: [] });
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState('7');

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/analytics', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not load analytics.');
      setData({ members: payload.members || [], logins: payload.logins || [], viewing: payload.viewing || [] });
      setError('');
      setSelected(current => current || payload.members?.find(member => member.role !== 'admin')?.user_id || payload.members?.[0]?.user_id || '');
    } catch (err) { setError(err.message || 'Analytics are unavailable.'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, []);

  const member = data.members.find(item => item.user_id === selected);
  const cutoff = Date.now() - Number(range) * 86400000;
  const logins = data.logins.filter(item => item.user_id === selected);
  const viewing = data.viewing.filter(item => item.user_id === selected && new Date(item.recorded_at).getTime() >= cutoff);
  const totalSeconds = viewing.reduce((sum, item) => sum + (Number(item.active_seconds) || 0), 0);
  const titleTotals = useMemo(() => {
    const map = new Map();
    viewing.forEach(item => {
      const key = item.title_key;
      const entry = map.get(key) || { title: item.title?.name || item.title?.title || 'Untitled', seconds: 0, count: 0 };
      entry.seconds += Number(item.active_seconds) || 0;
      entry.count += 1;
      map.set(key, entry);
    });
    return [...map.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 6);
  }, [viewing]);
  const daily = useMemo(() => {
    const days = Array.from({ length: Number(range) }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (Number(range) - index - 1));
      return { key: date.toDateString(), label: dayKey(date), seconds: 0 };
    });
    const byDay = new Map(days.map(day => [day.key, day]));
    viewing.forEach(item => {
      const key = new Date(item.recorded_at).toDateString();
      if (byDay.has(key)) byDay.get(key).seconds += Number(item.active_seconds) || 0;
    });
    return days;
  }, [viewing, range]);
  const maxDaily = Math.max(60, ...daily.map(day => day.seconds));
  const latestLogin = logins[0];

  return <section className="q-admin-analytics" aria-labelledby="q-admin-analytics-title">
    <div className="q-admin-analytics-head">
      <div><span className="q-admin-analytics-kicker">INTELLIGENCE CENTRE</span><h2 id="q-admin-analytics-title">User intelligence & watch analytics</h2><p>Login devices, approximate network location and estimated active-player time.</p></div>
      <button type="button" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/> Refresh data</button>
    </div>
    {error && <p className="q-auth-error" role="alert">{error}</p>}
    <div className="q-admin-analytics-summary">
      <article><span>Accounts</span><strong>{data.members.length}</strong></article>
      <article><span>Login events stored</span><strong>{data.logins.length}</strong></article>
      <article><span>Viewing events stored</span><strong>{data.viewing.length}</strong></article>
      <article><span>Tracked player time · selected</span><strong>{hours(totalSeconds)}</strong></article>
    </div>
    <div className="q-admin-analytics-layout">
      <aside className="q-admin-analytics-users">
        <div className="q-admin-analytics-subhead"><h3>Accounts</h3><span>{data.members.length}</span></div>
        {data.members.map(item => <button type="button" key={item.user_id} className={selected === item.user_id ? 'is-selected' : ''} onClick={() => setSelected(item.user_id)}>
          <span className="q-admin-analytics-avatar">{item.username.slice(0, 1).toUpperCase()}</span><span><b>{item.username}</b><small>{item.role} · {item.active ? 'Enabled' : 'Disabled'}</small></span><i/>
        </button>)}
        {!data.members.length && <p className="q-admin-analytics-empty">{loading ? 'Loading accounts…' : 'No accounts found.'}</p>}
      </aside>
      <div className="q-admin-analytics-detail">
        {!member ? <div className="q-admin-analytics-empty">Choose an account to inspect its activity.</div> : <>
          <div className="q-admin-analytics-profile"><div><span>ACCOUNT PROFILE</span><h3>{member.username}</h3><small>Created {dateLabel(member.created_at)}</small></div><span className={member.active ? 'q-admin-status is-active' : 'q-admin-status is-disabled'}>{member.active ? 'Enabled' : 'Disabled'}</span></div>
          <div className="q-admin-analytics-device-grid">
            <article><MapPin size={17}/><span>Latest approximate location</span><b>{latestLogin?.city || 'Unavailable'}{latestLogin?.region ? ', ' + latestLogin.region : ''}{latestLogin?.country ? ' · ' + latestLogin.country : ''}</b></article>
            <article><Smartphone size={17}/><span>Latest device</span><b>{latestLogin?.device_model || latestLogin?.device_type || 'Unknown'}</b></article>
            <article><Monitor size={17}/><span>OS & browser</span><b>{latestLogin ? latestLogin.operating_system + ' · ' + latestLogin.browser : 'No login data'}</b></article>
            <article><Globe2 size={17}/><span>Masked IP</span><b>{latestLogin?.ip_masked || 'Unavailable'}</b></article>
          </div>
          <div className="q-admin-analytics-section">
            <div className="q-admin-analytics-subhead"><div><h3><BarChart3 size={17}/> Active-player time</h3><small>Estimated time with the player page visible, not verified video playback.</small></div><select value={range} onChange={event => setRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div>
            <div className="q-admin-analytics-chart">{daily.map(day => <div className="q-admin-analytics-bar-col" key={day.key}><span>{hours(day.seconds)}</span><div><i style={{ height: Math.max(3, day.seconds / maxDaily * 100) + '%' }}/></div><small>{day.label}</small></div>)}</div>
            <div className="q-admin-analytics-total"><Clock3 size={16}/> {hours(totalSeconds)} estimated active-player time in this period</div>
          </div>
          <div className="q-admin-analytics-section">
            <div className="q-admin-analytics-subhead"><div><h3><Activity size={17}/> Most-watched titles</h3><small>Ranked by recorded active-player time.</small></div></div>
            {titleTotals.length ? <div className="q-admin-analytics-titles">{titleTotals.map(item => <div key={item.title}><span>{item.title}</span><b>{hours(item.seconds)}</b><small>{item.count} heartbeats</small></div>)}</div> : <p className="q-admin-analytics-empty">No viewing telemetry for this period yet.</p>}
          </div>
          <div className="q-admin-analytics-section">
            <div className="q-admin-analytics-subhead"><div><h3>Recent sign-ins</h3><small>Up to the latest 30 recorded events.</small></div></div>
            {logins.length ? <div className="q-admin-analytics-logins">{logins.slice(0, 30).map(item => <article key={item.id}><div><b>{item.device_model || item.device_type}</b><small>{item.operating_system} · {item.browser}</small></div><div><b>{[item.city, item.region, item.country].filter(Boolean).join(', ') || 'Location unavailable'}</b><small>{item.ip_masked || 'IP unavailable'} · {dateLabel(item.logged_in_at)}</small></div></article>)}</div> : <p className="q-admin-analytics-empty">No sign-in events have been recorded yet.</p>}
          </div>
        </>}
      </div>
    </div>
    <p className="q-admin-analytics-note">Privacy note: location is approximate and depends on trusted proxy headers. Device details are inferred from the browser user-agent and may be incomplete. IP addresses are masked before storage. External video players do not expose reliable play/pause state, so active-player time is an estimate. Data collection should be disclosed to users in the site's privacy notice.</p>
  </section>;
}
