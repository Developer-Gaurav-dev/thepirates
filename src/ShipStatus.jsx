import React, { useEffect, useState } from 'react';
import { Anchor, Bell, RefreshCw, X } from 'lucide-react';

export function ShipBroadcasts({ announcements = [], scope = 'guest' }) {
  const [dismissed, setDismissed] = useState([]);
  useEffect(() => { try { const stored = JSON.parse(sessionStorage.getItem('grand-line-broadcasts:' + scope) || '[]'); setDismissed(Array.isArray(stored) ? stored.filter(value => typeof value === 'string').slice(-100) : []); } catch { setDismissed([]); } }, [scope]);
  const dismiss = key => setDismissed(previous => { const next = [...previous, key].slice(-100); try { sessionStorage.setItem('grand-line-broadcasts:' + scope, JSON.stringify(next)); } catch { /* Broadcast dismissal still works while this screen is open. */ } return next; });
  const visible = announcements.filter(row => !dismissed.includes(row.id + ':' + (row.updatedAt || row.createdAt || '')));
  if (!visible.length) return null;
  return <div className="q-ship-broadcasts" aria-label="Captain’s broadcasts">{visible.map(row => <section className={'q-ship-broadcast is-' + row.severity} role={row.severity === 'warning' ? 'alert' : 'status'} key={row.id}><Bell size={19} aria-hidden="true" /><div><strong>{row.title}</strong><p>{row.message}</p></div><button type="button" aria-label={'Dismiss ' + row.title} onClick={() => dismiss(row.id + ':' + (row.updatedAt || row.createdAt || ''))}><X size={18} aria-hidden="true" /></button></section>)}</div>;
}

export function ShipyardScreen({ maintenance, onLogout, onRefresh }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const remaining = maintenance.endsAt ? Math.max(0, Date.parse(maintenance.endsAt) - now) : null;
  const hours = remaining == null ? null : Math.floor(remaining / 3600000), minutes = remaining == null ? null : Math.floor(remaining % 3600000 / 60000);
  return <main className="q-shipyard-screen"><div className="q-shipyard-emblem" aria-hidden="true"><Anchor size={64} /></div><section className="q-shipyard-content"><span>Grand Line</span><h1>The ship is in the yard.</h1><p>{maintenance.message || 'The captain is getting the next voyage ready. Boarding will reopen shortly.'}</p>{maintenance.endsAt && <p className="q-shipyard-return">Expected reopening: <time dateTime={maintenance.endsAt}>{new Date(maintenance.endsAt).toLocaleString()}</time></p>}{remaining > 0 && <p className="q-shipyard-countdown" role="timer">{hours}h {minutes}m until scheduled reopening</p>}<div className="q-shipyard-actions"><button type="button" className="q-primary" onClick={onRefresh || (() => window.location.reload())}><RefreshCw size={17} aria-hidden="true" /> Check status</button><button type="button" className="q-secondary" onClick={onLogout}>Log out</button></div><small>Your profiles and saved titles remain aboard.</small></section></main>;
}
