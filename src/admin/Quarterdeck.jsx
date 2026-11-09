import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './quarterdeck.css';

const TABS = [
  ['overview','Overview'],['permissions','Permissions'],['collections','Collections'],
  ['announcements','Announcements'],['analytics','Analytics'],['reports','Reports'],
  ['system','System'],['audit','Audit logs']
];

export default function Quarterdeck() {
  const [tab,setTab]=useState('overview');
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [announcementTitle,setAnnouncementTitle]=useState('');
  const [announcementBody,setAnnouncementBody]=useState('');
  const [collectionName,setCollectionName]=useState('');
  const [collectionDescription,setCollectionDescription]=useState('');
  const [settings,setSettings]=useState({maintenanceMode:false,registrationEnabled:false,homepageNotice:''});
  const [permissionUser,setPermissionUser]=useState('');
  const [permissionRules,setPermissionRules]=useState([]);
  const [ruleType,setRuleType]=useState('media_type');
  const [ruleValue,setRuleValue]=useState('movie');
  const [ruleEffect,setRuleEffect]=useState('allow');

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const r=await fetch('/api/admin/quarterdeck',{credentials:'same-origin'});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||'Could not load Quarterdeck.');
      setData(d);setSettings(d.settings||{maintenanceMode:false,registrationEnabled:false,homepageNotice:''});
      if(!permissionUser&&d.members?.some(m=>m.role==='viewer'))setPermissionUser(d.members.find(m=>m.role==='viewer').username);
    } catch(e){setError(e.message);} finally{setLoading(false);}
  },[permissionUser]);
  useEffect(()=>{load();},[load]);

  const act=async(payload)=>{
    setBusy(true);setError('');setMessage('');
    try{
      const r=await fetch('/api/admin/quarterdeck',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(payload)});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Action failed.');
      setMessage('Saved successfully.');await load();return d;
    }catch(e){setError(e.message);return null;}finally{setBusy(false);}
  };

  const selectedMember=useMemo(()=>data?.members?.find(m=>m.username===permissionUser),[data,permissionUser]);
  const loadPermissions=useCallback(async(username)=>{
    if(!username)return;
    try{
      const r=await fetch('/api/auth/permissions?username='+encodeURIComponent(username),{credentials:'same-origin'});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not load permissions.');
      setPermissionRules(d.rules||[]);
    }catch(e){setError(e.message);}
  },[]);
  useEffect(()=>{if(permissionUser)loadPermissions(permissionUser);},[permissionUser,loadPermissions]);

  const savePermissions=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const r=await fetch('/api/auth/permissions?username='+encodeURIComponent(permissionUser),{method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({rules:permissionRules})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save permissions.');
      setMessage('Permissions saved for '+permissionUser+'.');await load();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };

  const addRule=()=>{
    if(!ruleValue.trim())return;
    setPermissionRules(old=>[...old,{rule_type:ruleType,rule_value:ruleValue.trim(),effect:ruleEffect}]);
  };
  const members=data?.members||[],active=members.filter(m=>m.active).length;
  const activeAnnouncements=(data?.announcements||[]).filter(a=>a.active).length;
  const activeCollections=(data?.collections||[]).filter(c=>c.active).length;

  return <section className="q-quarterdeck">
    <div className="q-qd-heading"><div><span className="q-eyebrow">CAPTAIN'S CONTROL ROOM</span><h2>Quarterdeck</h2><p>One place to steer the Grandline platform.</p></div><button className="q-admin-refresh" onClick={load} disabled={loading}>↻ Refresh</button></div>
    <nav className="q-qd-tabs" aria-label="Admin sections">{TABS.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    {error&&<p className="q-auth-error" role="alert">{error}</p>}{message&&<p className="q-admin-success" role="status">{message}</p>}
    {loading&&!data?<div className="q-admin-empty">Loading control room…</div>:<>
      {tab==='overview'&&<div className="q-qd-view">
        <div className="q-qd-stats">
          <article><span>CREW ACCOUNTS</span><strong>{members.length}</strong><small>{active} enabled</small></article>
          <article><span>ANNOUNCEMENTS</span><strong>{activeAnnouncements}</strong><small>Active notices</small></article>
          <article><span>COLLECTIONS</span><strong>{activeCollections}</strong><small>Visible collections</small></article>
          <article><span>PERMISSION RULES</span><strong>{data?.permissions?.length||0}</strong><small>Across all viewers</small></article>
        </div>
        <div className="q-qd-grid">
          <article className="q-qd-card"><h3>Platform status</h3><p><i className="q-qd-dot good"/> Database connected</p><p><i className={data?.health?.tmdbConfigured?'q-qd-dot good':'q-qd-dot warn'}/>{data?.health?.tmdbConfigured?'TMDb token configured':'TMDb token missing'}</p><p><i className="q-qd-dot good"/> Admin APIs protected</p></article>
          <article className="q-qd-card"><h3>Recent crew</h3>{members.slice(0,5).map(m=><p className="q-qd-line" key={m.username}><b>{m.username}</b><span>{m.role} · {m.active?'enabled':'disabled'}</span></p>)}</article>
        </div>
      </div>}

      {tab==='permissions'&&<div className="q-qd-card">
        <h3>Viewer access rules</h3><p>Allow or deny titles, media types, and genres. Deny rules override allow rules.</p>
        <label className="q-qd-field">Choose viewer<select value={permissionUser} onChange={e=>setPermissionUser(e.target.value)}>{members.filter(m=>m.role==='viewer').map(m=><option key={m.username} value={m.username}>{m.username}</option>)}</select></label>
        {selectedMember?<><div className="q-qd-rule-form"><select value={ruleType} onChange={e=>setRuleType(e.target.value)}><option value="media_type">Media type</option><option value="genre">Genre</option><option value="title">Title ID</option></select><input value={ruleValue} onChange={e=>setRuleValue(e.target.value)} placeholder="movie, tv, Animation, movie:550…"/><select value={ruleEffect} onChange={e=>setRuleEffect(e.target.value)}><option value="allow">Allow</option><option value="deny">Deny</option></select><button onClick={addRule}>Add rule</button></div>
          <div className="q-qd-rules">{permissionRules.map((r,i)=><div key={i}><span>{r.effect.toUpperCase()}</span><b>{r.rule_type}</b><code>{r.rule_value}</code><button onClick={()=>setPermissionRules(old=>old.filter((_,n)=>n!==i))}>Remove</button></div>)}</div>
          <button className="q-admin-create-submit" disabled={busy} onClick={savePermissions}>{busy?'Saving…':'Save viewer permissions'}</button>
        </>:<p>No viewer account selected.</p>}
      </div>}

      {tab==='collections'&&<div className="q-qd-card"><h3>Curated collections</h3><p>Create named collections for future homepage curation. Items can be connected to catalogue titles in the next catalogue-management pass.</p>
        <form className="q-qd-form" onSubmit={e=>{e.preventDefault();act({action:'collection.create',name:collectionName,description:collectionDescription}).then(d=>{if(d){setCollectionName('');setCollectionDescription('');}});}}>
          <input placeholder="Collection name" value={collectionName} onChange={e=>setCollectionName(e.target.value)} maxLength={80} required/><input placeholder="Short description" value={collectionDescription} onChange={e=>setCollectionDescription(e.target.value)} maxLength={300}/><button disabled={busy}>Create collection</button>
        </form>
        <div className="q-qd-list">{(data?.collections||[]).map(c=><div key={c.id}><span><b>{c.name}</b><small>{c.description||'No description'} · {(c.items||[]).length} items</small></span><button onClick={()=>act({action:'collection.toggle',id:c.id,active:!c.active})}>{c.active?'Hide':'Show'}</button></div>)}</div>
      </div>}

      {tab==='announcements'&&<div className="q-qd-card"><h3>Announcements</h3><p>Publish notices for the crew. These are stored centrally; the public banner display is a separate rollout.</p>
        <form className="q-qd-form vertical" onSubmit={e=>{e.preventDefault();act({action:'announcement.create',title:announcementTitle,body:announcementBody}).then(d=>{if(d){setAnnouncementTitle('');setAnnouncementBody('');}});}}>
          <input placeholder="Announcement title" value={announcementTitle} onChange={e=>setAnnouncementTitle(e.target.value)} maxLength={100} required/><textarea placeholder="Message for your users…" value={announcementBody} onChange={e=>setAnnouncementBody(e.target.value)} maxLength={1000} required/><button disabled={busy}>Publish announcement</button>
        </form>
        <div className="q-qd-list">{(data?.announcements||[]).map(a=><div key={a.id}><span><b>{a.title}</b><small>{a.body}</small></span><button onClick={()=>act({action:'announcement.toggle',id:a.id,active:!a.active})}>{a.active?'Unpublish':'Publish'}</button></div>)}</div>
      </div>}

      {tab==='analytics'&&<div className="q-qd-card"><h3>Analytics</h3><p>Usage analytics will appear here once event tracking is enabled. We won't invent view counts or claim a user is watching based on a login timestamp.</p><div className="q-qd-empty"><b>Tracking not enabled yet</b><span>Next instrumentation: title opens, playback starts, watchlist changes and daily active users.</span></div></div>}

      {tab==='reports'&&<div className="q-qd-card"><h3>Reports & diagnostics</h3><div className="q-qd-checks"><p><b>Supabase database</b><span>Connected</span></p><p><b>TMDb API token</b><span>{data?.health?.tmdbConfigured?'Configured':'Not configured'}</span></p><p><b>Authentication</b><span>Owner-only server checks active</span></p><p><b>Catalog source</b><span>Cinemeta + TMDb on demand</span></p><p><b>Playback provider</b><span>External Nxsha embed · availability not independently verified</span></p></div></div>}

      {tab==='system'&&<div className="q-qd-card"><h3>Platform controls</h3><p>These settings are stored centrally. Maintenance mode and registration policy need public request enforcement before they can block traffic.</p>
        <div className="q-qd-setting"><span><b>Maintenance mode</b><small>Flag the platform as under maintenance.</small></span><button className={settings.maintenanceMode?'q-switch on':'q-switch'} role="switch" aria-checked={settings.maintenanceMode} onClick={()=>setSettings(s=>({...s,maintenanceMode:!s.maintenanceMode}))}><span/></button></div>
        <div className="q-qd-setting"><span><b>Public registration</b><small>Currently invite-only; enabling requires a public signup flow.</small></span><button className={settings.registrationEnabled?'q-switch on':'q-switch'} role="switch" aria-checked={settings.registrationEnabled} onClick={()=>setSettings(s=>({...s,registrationEnabled:!s.registrationEnabled}))}><span/></button></div>
        <label className="q-qd-field">Homepage notice<input value={settings.homepageNotice||''} onChange={e=>setSettings(s=>({...s,homepageNotice:e.target.value}))} maxLength={240} placeholder="Optional notice text"/></label>
        <button className="q-admin-create-submit" disabled={busy} onClick={()=>act({action:'settings',settings})}>Save platform settings</button>
        <small className="q-qd-muted">Maintenance and registration flags are configuration only until connected to the public app's request path.</small>
      </div>}

      {tab==='audit'&&<div className="q-qd-card"><h3>Admin audit trail</h3><p>Recent changes made through Quarterdeck.</p>
        <div className="q-qd-list">{(data?.auditLogs||[]).map(log=><div key={log.id}><span><b>{log.action}</b><small>{log.actor_username} · {log.target} · {new Date(log.created_at).toLocaleString()}</small></span><code>{JSON.stringify(log.details||{})}</code></div>)}</div>
        {!data?.auditLogs?.length&&<div className="q-qd-empty">No admin actions recorded yet.</div>}
      </div>}
    </>}
  </section>;
}
