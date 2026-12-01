import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, BarChart3, Clock3, Globe2, MapPin, Monitor, RefreshCw,
  Smartphone, Users, Eye, Film, Bookmark, ShieldCheck, CalendarDays,
  Laptop, Search, UserRound, TrendingUp, Clock, Layers3
} from 'lucide-react';

const hours = seconds => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  if (value < 60) return value + 's';
  const mins = Math.floor(value / 60);
  return mins < 60 ? mins + 'm' : Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm';
};
const dateLabel = value => value ? new Date(value).toLocaleString() : 'Unknown';
const dayLabel = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const titleName = item => item?.title?.name || item?.title?.title || item?.title?.original_name || 'Untitled';
const percent = (part, total) => total ? Math.round(part / total * 100) : 0;
const groupCount = (items, keyFn) => {
  const result = new Map();
  items.forEach(item => {
    const key = keyFn(item) || 'Unknown';
    result.set(key, (result.get(key) || 0) + 1);
  });
  return [...result.entries()].sort((a, b) => b[1] - a[1]);
};

function MiniBars({ items, valueKey = 'seconds', labelKey = 'label', format = hours }) {
  const max = Math.max(1, ...items.map(item => Number(item[valueKey]) || 0));
  return <div className="q-ai-bars">{items.map((item, index) => <div className="q-ai-bar" key={item.key || item[labelKey] || index}>
    <span>{format(Number(item[valueKey]) || 0)}</span><div><i style={{ height: Math.max(3, (Number(item[valueKey]) || 0) / max * 100) + '%' }}/></div><small>{item[labelKey]}</small>
  </div>)}</div>;
}

function Breakdown({ title, icon: Icon, items, empty = 'No data recorded yet.' }) {
  const total = items.reduce((sum, item) => sum + item[1], 0);
  return <section className="q-ai-panel">
    <h4><Icon size={16}/>{title}</h4>
    {items.length ? <div className="q-ai-breakdown">{items.slice(0, 7).map(([label, count]) => <div key={label}>
      <span>{label}</span><div><i style={{ width: percent(count, total) + '%' }}/></div><b>{count}</b>
    </div>)}</div> : <p className="q-admin-analytics-empty">{empty}</p>}
  </section>;
}

export default function AdminAnalytics() {
  const [data, setData] = useState({ members: [], logins: [], viewing: [], profiles: [], watchlist: [], sessions: [], limits: {} });
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState('7');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('overview');

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/analytics', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not load analytics.');
      const rows = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
      const members = rows(payload.members).map(item => ({
        ...item,
        user_id: String(item.user_id || item.username || ''),
        username: String(item.username || item.user_id || 'Unknown account')
      }));
      const profiles = rows(payload.profiles).map(item => ({ ...item, name: String(item.name || 'Profile') }));
      setData({
        members, logins: rows(payload.logins), viewing: rows(payload.viewing),
        profiles, watchlist: rows(payload.watchlist), sessions: rows(payload.sessions), generatedAt: payload.generatedAt,
        limits: payload.limits && typeof payload.limits === 'object' ? payload.limits : {}
      });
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
  const filteredMembers = data.members.filter(item => item.username.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedLogins = data.logins.filter(item => item.user_id === selected);
  const selectedViewing = data.viewing.filter(item => item.user_id === selected && new Date(item.recorded_at).getTime() >= cutoff);
  const selectedProfiles = data.profiles.filter(item => item.user_id === selected);
  const selectedWatchlist = data.watchlist.filter(item => item.user_id === selected);
  const selectedSessions = data.sessions.filter(item => item.user_id === selected);
  const totalSeconds = selectedViewing.reduce((sum, item) => sum + (Number(item.active_seconds) || 0), 0);
  const globalSeconds = data.viewing.reduce((sum, item) => sum + (Number(item.active_seconds) || 0), 0);
  const activeUsers7d = new Set(data.viewing.filter(item => Date.now() - new Date(item.recorded_at).getTime() <= 7 * 86400000).map(item => item.user_id)).size;
  const enabledCount = data.members.filter(item => item.active).length;
  const disabledCount = data.members.length - enabledCount;
  const globalDays = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, index) => {
      const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (13 - index));
      return { key: date.toDateString(), label: dayLabel(date), seconds: 0 };
    });
    const byDay = new Map(days.map(day => [day.key, day]));
    data.viewing.forEach(item => {
      const day = byDay.get(new Date(item.recorded_at).toDateString());
      if (day) day.seconds += Number(item.active_seconds) || 0;
    });
    return days;
  }, [data.viewing]);
  const userDays = useMemo(() => {
    const days = Array.from({ length: Number(range) }, (_, index) => {
      const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (Number(range) - index - 1));
      return { key: date.toDateString(), label: dayLabel(date), seconds: 0 };
    });
    const byDay = new Map(days.map(day => [day.key, day]));
    selectedViewing.forEach(item => {
      const day = byDay.get(new Date(item.recorded_at).toDateString());
      if (day) day.seconds += Number(item.active_seconds) || 0;
    });
    return days;
  }, [selectedViewing, range]);
  const titleTotals = useMemo(() => {
    const map = new Map();
    selectedViewing.forEach(item => {
      const key = item.title_key;
      const entry = map.get(key) || { key, title: titleName(item), seconds: 0, count: 0 };
      entry.seconds += Number(item.active_seconds) || 0; entry.count += 1; map.set(key, entry);
    });
    return [...map.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 12);
  }, [selectedViewing]);
  const globalTitles = useMemo(() => {
    const map = new Map();
    data.viewing.forEach(item => {
      const entry = map.get(item.title_key) || { key: item.title_key, title: titleName(item), seconds: 0, users: new Set() };
      entry.seconds += Number(item.active_seconds) || 0; entry.users.add(item.user_id); map.set(item.title_key, entry);
    });
    return [...map.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 8);
  }, [data.viewing]);
  const latestLogin = selectedLogins[0];
  const lastActivity = data.viewing.find(item => item.user_id === selected);
  const deviceMix = groupCount(selectedLogins, item => item.device_model || item.device_type);
  const browserMix = groupCount(selectedLogins, item => item.browser);
  const osMix = groupCount(selectedLogins, item => item.operating_system);
  const locationMix = groupCount(selectedLogins, item => [item.city, item.region, item.country].filter(Boolean).join(', '));
  const activeHours = groupCount(selectedViewing, item => new Date(item.recorded_at).getHours().toString().padStart(2, '0') + ':00');
  const avgHeartbeat = selectedViewing.length ? Math.round(totalSeconds / selectedViewing.length) : 0;

  return <section className="q-admin-analytics" aria-labelledby="q-admin-analytics-title">
    <div className="q-admin-analytics-head">
      <div><span className="q-admin-analytics-kicker">GRAND LINE · INTELLIGENCE CENTRE</span><h2 id="q-admin-analytics-title">Admin intelligence dashboard</h2><p>Account activity, devices, approximate locations and viewing patterns in one place.</p></div>
      <button type="button" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/> Refresh data</button>
    </div>
    {error && <p className="q-auth-error" role="alert">{error}</p>}
    <div className="q-ai-global-stats">
      <article><Users/><span>Total accounts</span><b>{data.members.length}</b><small>{enabledCount} enabled · {disabledCount} disabled</small></article>
      <article><Activity/><span>Active viewers · 7 days</span><b>{activeUsers7d}</b><small>Users with recorded viewing events</small></article>
      <article><Clock3/><span>Tracked player time</span><b>{hours(globalSeconds)}</b><small>All retained viewing events</small></article>
      <article><Eye/><span>Viewing events</span><b>{data.viewing.length.toLocaleString()}</b><small>Stored heartbeat records</small></article>
      <article><ShieldCheck/><span>Login events</span><b>{data.logins.length.toLocaleString()}</b><small>Recorded sign-ins</small></article>
      <article><Monitor/><span>Active refresh sessions</span><b>{data.sessions.length.toLocaleString()}</b><small>Currently unexpired sessions</small></article>
      <article><Layers3/><span>Profiles / watchlists</span><b>{data.profiles.length} / {data.watchlist.length}</b><small>Stored profile and saved-title rows</small></article>
    </div>
    <div className="q-ai-global-grid">
      <section className="q-ai-panel q-ai-global-chart"><div className="q-ai-panel-head"><h3><TrendingUp size={17}/> Site-wide viewing · 14 days</h3><small>Estimated active-player time per day</small></div><MiniBars items={globalDays}/></section>
      <section className="q-ai-panel"><div className="q-ai-panel-head"><h3><Film size={17}/> Most watched across the site</h3><small>By recorded active-player time</small></div>
        {globalTitles.length ? <div className="q-ai-ranking">{globalTitles.map((item,index)=><div key={item.key}><b>{index+1}</b><span>{item.title}<small>{item.users.size} unique account(s)</small></span><strong>{hours(item.seconds)}</strong></div>)}</div> : <p className="q-admin-analytics-empty">No viewing activity recorded yet.</p>}
      </section>
    </div>
    <div className="q-ai-workspace">
      <aside className="q-admin-analytics-users q-ai-account-list">
        <div className="q-admin-analytics-subhead"><h3>Accounts</h3><span>{filteredMembers.length}/{data.members.length}</span></div>
        <label className="q-ai-search"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an account…"/></label>
        {filteredMembers.map(item => <button type="button" key={item.user_id} className={selected === item.user_id ? 'is-selected' : ''} onClick={() => {setSelected(item.user_id);setTab('overview');}}>
          <span className="q-admin-analytics-avatar">{item.username.slice(0, 1).toUpperCase()}</span><span><b>{item.username}</b><small>{item.role} · {item.active ? 'Enabled' : 'Disabled'}</small></span><i className={item.active?'is-enabled':''}/>
        </button>)}
        {!filteredMembers.length && <p className="q-admin-analytics-empty">{loading ? 'Loading accounts…' : 'No matching accounts.'}</p>}
      </aside>
      <div className="q-admin-analytics-detail q-ai-detail">
        {!member ? <div className="q-admin-analytics-empty">Choose an account to inspect its activity.</div> : <>
          <div className="q-admin-analytics-profile"><div><span>ACCOUNT INTELLIGENCE</span><h3>{member.username}</h3><small>Created {dateLabel(member.created_at)} · Last seen {dateLabel(member.last_seen)}</small></div><span className={member.active ? 'q-admin-status is-active' : 'q-admin-status is-disabled'}>{member.active ? 'Enabled' : 'Disabled'}</span></div>
          <nav className="q-ai-tabs" aria-label="Account analytics sections">
            {['overview','watching','devices','profiles'].map(value=><button type="button" key={value} className={tab===value?'active':''} onClick={()=>setTab(value)}>{value==='overview'?'Overview':value==='watching'?'Watch activity':value==='devices'?'Devices & logins':'Profiles & saves'}</button>)}
          </nav>
          {tab==='overview' && <>
            <div className="q-ai-user-stats">
              <article><Clock/><span>Tracked time</span><b>{hours(totalSeconds)}</b></article>
              <article><Activity/><span>Viewing events</span><b>{selectedViewing.length}</b></article>
              <article><ShieldCheck/><span>Recorded sign-ins</span><b>{selectedLogins.length}</b></article>
              <article><Monitor/><span>Active device sessions</span><b>{selectedSessions.length}</b></article>
              <article><UserRound/><span>Profiles</span><b>{selectedProfiles.length}</b></article>
              <article><Bookmark/><span>Saved titles</span><b>{selectedWatchlist.length}</b></article>
              <article><CalendarDays/><span>Last watch event</span><b>{lastActivity ? dateLabel(lastActivity.recorded_at) : 'None'}</b></article>
            </div>
            <section className="q-ai-panel"><div className="q-ai-panel-head"><h3><BarChart3 size={17}/> Viewing trend</h3><select value={range} onChange={event => setRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div><MiniBars items={userDays}/><p className="q-ai-muted">{hours(totalSeconds)} tracked active-player time · {avgHeartbeat}s average per heartbeat</p></section>
            <div className="q-ai-two-col">
              <Breakdown title="Device types" icon={Smartphone} items={deviceMix}/>
              <Breakdown title="Browsers" icon={Globe2} items={browserMix}/>
              <Breakdown title="Operating systems" icon={Laptop} items={osMix}/>
              <Breakdown title="Approximate login locations" icon={MapPin} items={locationMix}/>
            </div>
            <section className="q-ai-panel"><h4><Film size={16}/> Top titles for this account</h4>{titleTotals.length?<div className="q-ai-ranking">{titleTotals.slice(0,6).map((item,index)=><div key={item.key}><b>{index+1}</b><span>{item.title}<small>{item.count} activity heartbeat(s)</small></span><strong>{hours(item.seconds)}</strong></div>)}</div>:<p className="q-admin-analytics-empty">No viewing telemetry for this period yet.</p>}</section>
          </>}
          {tab==='watching' && <>
            <section className="q-ai-panel"><div className="q-ai-panel-head"><h3><Activity size={17}/> Watch activity timeline</h3><select value={range} onChange={event => setRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div><MiniBars items={userDays}/><p className="q-ai-muted">This measures heartbeat-reported active-player page time, not independently verified video playback.</p></section>
            <section className="q-ai-panel"><h4><Clock3 size={16}/> Recent viewing events</h4>{selectedViewing.length?<div className="q-ai-table-wrap"><table className="q-ai-table"><thead><tr><th>Title</th><th>Profile</th><th>Recorded at</th><th>Seconds</th></tr></thead><tbody>{selectedViewing.slice(0,100).map(item=><tr key={item.id}><td>{titleName(item)}</td><td>{selectedProfiles.find(profile=>profile.id===item.profile_id)?.name||'Profile'}</td><td>{dateLabel(item.recorded_at)}</td><td>{item.active_seconds}s</td></tr>)}</tbody></table></div>:<p className="q-admin-analytics-empty">No viewing events in this period.</p>}</section>
            <div className="q-ai-two-col"><Breakdown title="Most active hours" icon={Clock} items={activeHours}/><section className="q-ai-panel"><h4><Film size={16}/> Title totals</h4>{titleTotals.length?<div className="q-ai-ranking">{titleTotals.map((item,index)=><div key={item.key}><b>{index+1}</b><span>{item.title}<small>{item.count} heartbeats</small></span><strong>{hours(item.seconds)}</strong></div>)}</div>:<p className="q-admin-analytics-empty">No title data.</p>}</section></div>
          </>}
          {tab==='devices' && <>
            <div className="q-admin-analytics-device-grid">
              <article><MapPin size={17}/><span>Latest approximate location</span><b>{latestLogin ? [latestLogin.city,latestLogin.region,latestLogin.country].filter(Boolean).join(', ')||'Unavailable' : 'No login data'}</b></article>
              <article><Smartphone size={17}/><span>Latest device / handset</span><b>{latestLogin?.device_model || latestLogin?.device_type || 'Unknown'}</b></article>
              <article><Monitor size={17}/><span>Operating system & browser</span><b>{latestLogin ? (latestLogin.operating_system||'Unknown')+' · '+(latestLogin.browser||'Unknown') : 'No login data'}</b></article>
              <article><Globe2 size={17}/><span>Masked IP</span><b>{latestLogin?.ip_masked || 'Unavailable'}</b></article>
            </div>
            <div className="q-ai-two-col"><Breakdown title="Devices seen" icon={Smartphone} items={deviceMix}/><Breakdown title="Browser versions / families" icon={Globe2} items={browserMix}/><Breakdown title="Operating systems" icon={Laptop} items={osMix}/><Breakdown title="Locations" icon={MapPin} items={locationMix}/></div>
            <section className="q-ai-panel"><h4><Monitor size={16}/> Active refresh sessions</h4><p className="q-ai-muted">These are unexpired Supabase refresh sessions, not a live online indicator. Revoking them stops future refreshes; already-issued access tokens expire separately.</p>{selectedSessions.length?<div className="q-ai-table-wrap"><table className="q-ai-table"><thead><tr><th>Session device / browser</th><th>Masked network IP</th><th>Created</th><th>Last refreshed</th><th>Expires</th></tr></thead><tbody>{selectedSessions.map((item,index)=><tr key={item.created_at+'-'+index}><td>{item.user_agent||'Unknown'}</td><td>{item.ip_masked||'Unavailable'}</td><td>{dateLabel(item.created_at)}</td><td>{dateLabel(item.last_refreshed_at)}</td><td>{dateLabel(item.expires_at)}</td></tr>)}</tbody></table></div>:<p className="q-admin-analytics-empty">No unexpired refresh sessions found.</p>}</section>
            <section className="q-ai-panel"><h4><ShieldCheck size={16}/> Sign-in history</h4>{selectedLogins.length?<div className="q-ai-login-list">{selectedLogins.slice(0,100).map(item=><article key={item.id}><div><b>{item.device_model||item.device_type||'Unknown device'}</b><small>{item.operating_system||'Unknown OS'} · {item.browser||'Unknown browser'}</small></div><div><b>{[item.city,item.region,item.country].filter(Boolean).join(', ')||'Location unavailable'}</b><small>{item.ip_masked||'IP unavailable'} · {dateLabel(item.logged_in_at)}</small></div></article>)}</div>:<p className="q-admin-analytics-empty">No sign-in events recorded yet.</p>}</section>
          </>}
          {tab==='profiles' && <>
            <section className="q-ai-panel"><h4><Users size={16}/> Viewer profiles</h4>{selectedProfiles.length?<div className="q-ai-profile-grid">{selectedProfiles.map(profile=><article key={profile.id}><div className="q-ai-profile-avatar">{profile.avatar||profile.name.slice(0,1).toUpperCase()}</div><b>{profile.name}</b><small>{profile.is_primary?'Primary profile': 'Additional profile'}{profile.is_kids?' · Kids profile':''}</small><small>Created {dateLabel(profile.created_at)}</small><small>Updated {dateLabel(profile.updated_at)}</small></article>)}</div>:<p className="q-admin-analytics-empty">No profiles found.</p>}</section>
            <section className="q-ai-panel"><h4><Bookmark size={16}/> Watchlist / saved titles</h4>{selectedWatchlist.length?<div className="q-ai-table-wrap"><table className="q-ai-table"><thead><tr><th>Title</th><th>Profile</th><th>Last updated</th></tr></thead><tbody>{selectedWatchlist.slice(0,200).map((item,index)=><tr key={item.title_key||index}><td>{titleName(item)}</td><td>{selectedProfiles.find(profile=>profile.id===item.profile_id)?.name||'Account-wide'}</td><td>{dateLabel(item.updated_at)}</td></tr>)}</tbody></table></div>:<p className="q-admin-analytics-empty">No saved titles found.</p>}</section>
            <section className="q-ai-panel"><h4><ShieldCheck size={16}/> Account controls & access</h4><div className="q-ai-access-grid"><div><small>Account state</small><b>{member.active?'Enabled':'Disabled'}</b></div><div><small>Role</small><b>{member.role}</b></div><div><small>Content access expiry</small><b>{member.content_expires_at?dateLabel(member.content_expires_at):'No expiry recorded'}</b></div><div><small>Content restrictions</small><b>{member.content_settings&&Object.keys(member.content_settings).length?JSON.stringify(member.content_settings):'Default / none recorded'}</b></div></div></section>
          </>}
        </>}
      </div>
    </div>
    <p className="q-admin-analytics-note">Data boundaries: location is approximate IP-based metadata, not GPS. IP addresses are masked before storage. Device and handset names are inferred from browser user-agent and may be generic or unavailable. Watch time is heartbeat-estimated active-player page time; an external player does not expose reliable play/pause state. Only events collected after telemetry deployment exist—older viewing and login history cannot be reconstructed. Current API caps: {(data.limits?.loginEvents ?? 2000)} login events, {(data.limits?.viewingEvents ?? 5000)} viewing events, {(data.limits?.profiles ?? 2000)} profiles and {(data.limits?.watchlist ?? 5000)} saved-title rows. Last refreshed {dateLabel(data.generatedAt)}.</p>
  </section>;
}
