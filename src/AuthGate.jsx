import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Eye, EyeOff, LoaderCircle, LogOut, Plus, Play, ShieldCheck, X} from 'lucide-react';
import './auth.css';
import AdminContentManager from './AdminContentManager.jsx';
import AdminAnalytics from './AdminAnalytics.jsx';
import ProfileGate from './ProfileGate.jsx';

class AdminPanelErrorBoundary extends React.Component {
  constructor(props){super(props);this.state={failed:false};}
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error){console.error('Admin analytics failed to render:',error);}
  render(){return this.state.failed?<section className="q-ai-panel" role="alert"><h3>Analytics temporarily unavailable</h3><p>The access manager is still available. Refresh the page to retry analytics.</p></section>:this.props.children;}
}

function MaintenanceScreen(){
  const reopenAt=1794767400000;
  const [remaining,setRemaining]=useState(()=>Math.max(0,reopenAt-Date.now()));
  useEffect(()=>{const tick=()=>setRemaining(Math.max(0,reopenAt-Date.now()));tick();const timer=setInterval(tick,1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{if(remaining===0)window.location.reload();},[remaining]);
  const days=Math.floor(remaining/86400000),hours=Math.floor(remaining%86400000/3600000),minutes=Math.floor(remaining%3600000/60000),seconds=Math.floor(remaining%60000/1000);
  const pad=value=>String(value).padStart(2,'0');
  return <main className="q-maintenance-screen">
    <div className="q-blackhole-scene" aria-hidden="true"><div className="q-blackhole-halo"/><div className="q-blackhole-disk"/><div className="q-blackhole-core"/></div>
    <div className="q-maintenance-content">
      <span className="q-maintenance-brand">GRAND LINE</span>
      <span className="q-maintenance-kicker">A BRIEF PAUSE IN OUR UNIVERSE</span>
      <h1>We’ll be back soon.</h1>
      <p className="q-maintenance-apology">We’re sincerely sorry for the interruption. Grand Line is currently undergoing development as we work to make your experience better. Thank you for your patience and for being part of our journey.</p>
      <p className="q-maintenance-return">We expect to welcome you back on Monday, November 16 at 12:00 AM IST.</p>
      <div className="q-maintenance-countdown" role="timer" aria-label={`${days} days ${hours} hours ${minutes} minutes ${seconds} seconds until reopening`}>
        {[['DAYS',days],['HOURS',hours],['MINUTES',minutes],['SECONDS',seconds]].map(([label,value])=><div className="q-maintenance-time" key={label}><strong>{pad(value)}</strong><span>{label}</span></div>)}
      </div>
      <p className="q-maintenance-contact"><strong>For more details, contact Gaurav.</strong></p>
      <span className="q-maintenance-thanks">THANK YOU FOR UNDERSTANDING</span>
    </div>
  </main>;
}

export default function AuthGate({App}){
  const [user,setUser]=useState(null),[checking,setChecking]=useState(true);
  const [id,setId]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [accountPanel,setAccountPanel]=useState(''),[signupPassword,setSignupPassword]=useState(''),[signupConfirm,setSignupConfirm]=useState('');
  const [sessionError,setSessionError]=useState('');
  const refreshing=useRef(false);
  const authVersion=useRef(0);
  const [members,setMembers]=useState([]),[newId,setNewId]=useState(''),[newPassword,setNewPassword]=useState('');
  const [showNewPassword,setShowNewPassword]=useState(false),[adminError,setAdminError]=useState(''),[adminMessage,setAdminMessage]=useState('');
  const [showAdmin,setShowAdmin]=useState(false),[membersLoading,setMembersLoading]=useState(false);
  const [memberSearch,setMemberSearch]=useState(''),[memberFilter,setMemberFilter]=useState('all');
  const [resetTarget,setResetTarget]=useState(''),[resetPassword,setResetPassword]=useState(''),[busyAction,setBusyAction]=useState('');
  const [selectedMembers,setSelectedMembers]=useState([]),[memberSort,setMemberSort]=useState('recent'),[memberRole,setMemberRole]=useState('all'),[showResetPassword,setShowResetPassword]=useState(false);
  const [selectedProfile,setSelectedProfile]=useState(null);

  const refreshUser=useCallback(async()=>{
    if(refreshing.current)return;
    refreshing.current=true;
    const version=authVersion.current;
    try{
      const response=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
      const data=await response.json();
      if(version!==authVersion.current)return;
      if(response.status===401||response.status===403){setUser(null);setShowAdmin(false);setSessionError('');return;}
      if(!response.ok)throw new Error('Unable to check your session. Please retry.');
      setUser(previous=>previous?.userId===data.user?.userId&&previous?.id===data.user?.id&&previous?.role===data.user?.role?previous:data.user);
      setSessionError('');
    }catch{if(version===authVersion.current)setSessionError('Connection interrupted. Your session will be checked again shortly.');}
    finally{refreshing.current=false;setChecking(false);}
  },[]);
  useEffect(()=>{refreshUser();const checkVisible=()=>{if(document.visibilityState==='visible')refreshUser();};const timer=setInterval(checkVisible,30000);window.addEventListener('focus',checkVisible);return ()=>{clearInterval(timer);window.removeEventListener('focus',checkVisible);};},[refreshUser]);
  useEffect(()=>{setSelectedProfile(null);},[user?.userId]);
  const login=async(event)=>{
    event.preventDefault();setBusy(true);setError('');
    try{const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id,password})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Login failed.');authVersion.current++;setUser(data.user);setPassword('');setSessionError('');}
    catch(err){setError(err.message||'Unable to log in.');}finally{setBusy(false);}
  };
  const signup=async(event)=>{
    event.preventDefault();setError('');
    const username=id.trim().toLowerCase();
    if(!/^[a-z0-9._-]{3,32}$/.test(username)){setError('Use 3–32 letters, numbers, dots, underscores or hyphens for your ID.');return;}
    if(signupPassword.length<12){setError('Choose a password with at least 12 characters.');return;}
    if(signupPassword!==signupConfirm){setError('The passwords do not match.');return;}
    setBusy(true);
    try{
      const response=await fetch('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:username,password:signupPassword})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not create your account.');
      authVersion.current++;setUser(data.user);setPassword('');setSignupPassword('');setSignupConfirm('');setAccountPanel('');setSessionError('');
    }catch(err){setError(err.message||'Unable to create your account.');}
    finally{setBusy(false);}
  };
  const logout=async()=>{setSelectedProfile(null);authVersion.current++;try{const response=await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error();setUser(null);setShowAdmin(false);setSessionError('');}catch{setSessionError('Could not log out. Check your connection and try again.');}};
  const loadMembers=async()=>{
    setAdminError('');setMembersLoading(true);
    try{const response=await fetch('/api/admin/members',{credentials:'same-origin'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load accounts.');setMembers(data.members||[]);}
    finally{setMembersLoading(false);}
  };
  useEffect(()=>{
    if(user?.role!=='admin'||!showAdmin) return;
    loadMembers().catch(e=>setAdminError(e.message));
    const timer=setInterval(()=>loadMembers().catch(e=>setAdminError(e.message)),30000);
    return ()=>clearInterval(timer);
  },[user,showAdmin]);
  const createMember=async(event)=>{
    event.preventDefault();setAdminError('');setAdminMessage('');setBusyAction('create');
    try{const response=await fetch('/api/admin/members',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:newId.trim().toLowerCase(),password:newPassword})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not create account.');setNewId('');setNewPassword('');setShowNewPassword(false);setAdminMessage('Account '+data.member.username+' created successfully.');await loadMembers();}
    catch(e){setAdminError(e.message);}finally{setBusyAction('');}
  };
  const updateMember=async(id,payload)=>{
    setAdminError('');setAdminMessage('');setBusyAction(id);
    try{const response=await fetch('/api/admin/members',{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id,...payload})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Update failed.');setAdminMessage(payload.password?'Password updated for '+id+'.':'Access updated for '+id+'.');setResetTarget('');setResetPassword('');await loadMembers();}
    catch(e){setAdminError(e.message);}finally{setBusyAction('');}
  };
  const forceLogoutMember=async(username)=>{
    if(!window.confirm(`Log out ${username} from every device? Their active sessions will be revoked and they will need to sign in again.`))return;
    setAdminError('');setAdminMessage('');setBusyAction(`logout:${username}`);
    try{
      const response=await fetch('/api/admin/members',{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:username,revoke_sessions:true})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not revoke this account’s sessions.');
      setAdminMessage(`Revoked ${data.revokedSessions||0} session(s) for ${username}. Existing access tokens may remain valid until they expire.`);
      await loadMembers();
    }catch(error){setAdminError(error.message);}finally{setBusyAction('');}
  };
  const copyAccessId=async(value)=>{
    try{await navigator.clipboard.writeText(value);setAdminMessage('Access ID '+value+' copied.');setAdminError('');}
    catch{setAdminError('Clipboard access is unavailable. Select and copy the Access ID manually.');}
  };
  const isOnline=member=>Boolean(member.last_seen)&&Date.now()-new Date(member.last_seen).getTime()<90000;
  const visibleMembers=members.filter(member=>{
    const matchesSearch=member.username.toLowerCase().includes(memberSearch.trim().toLowerCase());
    const seenAt=member.last_seen?new Date(member.last_seen).getTime():0;
    const matchesFilter=memberFilter==='all'||(memberFilter==='enabled'?member.active:memberFilter==='disabled'?!member.active:memberFilter==='online'?isOnline(member):memberFilter==='never'?!seenAt:seenAt>0&&Date.now()-seenAt>30*86400000);
    const matchesRole=memberRole==='all'||member.role===memberRole;
    return matchesSearch&&matchesFilter&&matchesRole;
  }).sort((a,b)=>memberSort==='name'?a.username.localeCompare(b.username):memberSort==='oldest'?new Date(a.created_at||0)-new Date(b.created_at||0):memberSort==='online'?Number(isOnline(b))-Number(isOnline(a)):new Date(b.created_at||0)-new Date(a.created_at||0));
  const onlineCount=members.filter(isOnline).length;
  const activeCount=members.filter(member=>member.active).length,disabledCount=members.length-activeCount;
  const neverSeenCount=members.filter(member=>!member.last_seen).length;
  const staleCount=members.filter(member=>member.last_seen&&Date.now()-new Date(member.last_seen).getTime()>30*86400000).length;
  const selectableMembers=visibleMembers.filter(member=>member.role!=='admin');
  const toggleMemberSelection=(username)=>setSelectedMembers(current=>current.includes(username)?current.filter(id=>id!==username):[...current,username]);
  const toggleAllVisible=()=>setSelectedMembers(current=>selectableMembers.every(member=>current.includes(member.username))?current.filter(id=>!selectableMembers.some(member=>member.username===id)):[...new Set([...current,...selectableMembers.map(member=>member.username)])]);
  const exportMembers=()=>{
    const rows=[['Access ID','Role','Status','Presence','Created','Last seen'],...visibleMembers.map(member=>[member.username,member.role,member.active?'Enabled':'Disabled',isOnline(member)?'Online':'Offline',member.created_at||'',member.last_seen||''])];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='grand-line-members.csv';link.click();URL.revokeObjectURL(url);
  };

  const generatePassword=()=>{const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_";const bytes=new Uint32Array(20);crypto.getRandomValues(bytes);return Array.from(bytes,value=>alphabet[value%alphabet.length]).join("");};
  const generateInvitePassword=()=>{setNewPassword(generatePassword());setShowNewPassword(true);setAdminMessage("A strong temporary password was generated. Copy it before creating the account.");};
  const generateResetPassword=()=>{setResetPassword(generatePassword());setShowResetPassword(true);};
  const copyPassword=async(value)=>{try{await navigator.clipboard.writeText(value);setAdminMessage("Temporary password copied. Share it privately.");setAdminError("");}catch{setAdminError("Clipboard access is unavailable. Select and copy manually.");}};
  const selectInactiveMembers=()=>setSelectedMembers(current=>[...new Set([...current,...members.filter(member=>member.role!=="admin"&&(!member.last_seen||Date.now()-new Date(member.last_seen).getTime()>30*86400000)).map(member=>member.username)])]);
  const exportSelectedMembers=()=>{const chosen=members.filter(member=>selectedMembers.includes(member.username));if(!chosen.length)return;const rows=[["Access ID","Role","Status","Presence","Created","Last seen"],...chosen.map(member=>[member.username,member.role,member.active?"Enabled":"Disabled",isOnline(member)?"Online":"Offline",member.created_at||"",member.last_seen||""])];const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\\r\\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const link=document.createElement("a");link.href=url;link.download="grand-line-selected-members.csv";link.click();URL.revokeObjectURL(url);};
  const bulkSetAccess=async(active)=>{
    const targets=selectedMembers.filter(username=>members.some(member=>member.username===username&&member.role!=='admin'));
    if(!targets.length)return;
    if(!window.confirm(`${active?'Enable':'Disable'} access for ${targets.length} selected account(s)?`))return;
    setBusyAction('bulk');setAdminError('');setAdminMessage('');
    try{
      for(const username of targets){const response=await fetch('/api/admin/members',{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:username,active})});const data=await response.json();if(!response.ok)throw new Error(data.error||`Could not update ${username}.`);}
      setSelectedMembers([]);setAdminMessage(`Access ${active?'enabled':'disabled'} for ${targets.length} account(s).`);await loadMembers();
    }catch(error){setAdminError(error.message);await loadMembers().catch(()=>{});}finally{setBusyAction('');}
  };

  if(checking)return <div className="q-auth-screen q-auth-checking"><div className="q-auth-loading" role="status"><span className="q-auth-logo"><Play size={22} fill="currentColor" aria-hidden="true"/></span><LoaderCircle className="spin" size={20} aria-hidden="true"/><p>Checking access…</p></div></div>;
  if(!user)return <>
    <App user={{id:'guest',userId:'guest',role:'guest'}} profile={{id:'guest',name:'Guest',accessToken:''}} onSwitchProfile={()=>{}} onLogout={()=>{}} />
    <div className="q-guest-account-actions"><button type="button" onClick={()=>{setAccountPanel('signup');setError('');}}>Sign up</button><button type="button" onClick={()=>{setAccountPanel('login');setError('');}}>Log in</button></div>
    {accountPanel&&<div className="q-account-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget){setAccountPanel('');setError('');}}}>
      <section className="q-account-dialog" role="dialog" aria-modal="true" aria-labelledby="q-account-title">
        <button className="q-account-close" type="button" aria-label="Close" onClick={()=>{setAccountPanel('');setError('');}}>×</button>
        <span className="q-account-kicker">GRAND LINE ACCOUNT</span>
        <h2 id="q-account-title">{accountPanel==='signup'?'Create your account':'Welcome back'}</h2>
        <p>{accountPanel==='signup'?'Save your watchlist and access your account on other devices. Guest viewing stays available without an account.':'Log in to open your saved profiles and account data.'}</p>
        <form onSubmit={accountPanel==='signup'?signup:login}>
          <label htmlFor="q-account-id">Username</label>
          <input id="q-account-id" value={id} onChange={event=>setId(event.target.value)} autoComplete="username" minLength={3} maxLength={32} required/>
          <label htmlFor="q-account-password">Password</label>
          <input id="q-account-password" type="password" value={accountPanel==='signup'?signupPassword:password} onChange={event=>accountPanel==='signup'?setSignupPassword(event.target.value):setPassword(event.target.value)} autoComplete={accountPanel==='signup'?'new-password':'current-password'} minLength={accountPanel==='signup'?12:1} maxLength={128} required/>
          {accountPanel==='signup'&&<><label htmlFor="q-account-confirm">Confirm password</label><input id="q-account-confirm" type="password" value={signupConfirm} onChange={event=>setSignupConfirm(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} required/><small>Username: 3–32 characters. Password: at least 12 characters.</small></>}
          {error&&<div className="q-auth-error" role="alert">{error}</div>}
          <button className="q-primary q-account-submit" disabled={busy}>{busy?(accountPanel==='signup'?'Creating…':'Logging in…'):(accountPanel==='signup'?'Create account':'Log in')}</button>
        </form>
        <button className="q-account-switch" type="button" onClick={()=>{setAccountPanel(accountPanel==='signup'?'login':'signup');setError('');}}>{accountPanel==='signup'?'Already have an account? Log in':'New to Grand Line? Sign up'}</button>
      </section>
    </div>}
  </>;
  if(!user)return <main className="q-auth-screen">
    <section className="q-auth-art" aria-label="Discover Grand Line">
      <img src="https://image.tmdb.org/t/p/w1280/eZ239CUp1d6OryZEBPnO2n87gMG.jpg" alt="" className="q-auth-backdrop"/>
      <div className="q-auth-art-shade"/>
      <div className="q-auth-brand"><span className="q-auth-logo"><Play size={22} fill="currentColor" aria-hidden="true"/></span><span>Grand Line</span></div>
      <div className="q-auth-art-copy"><span className="q-auth-art-label">A little closer to your next favorite.</span><h2>Good stories.<br/>{' '}Great company.</h2><p>Find a film, keep a watchlist, and make time for something worth watching.</p></div>
      <div className="q-auth-film-credit"><span>Dune: Part Two</span><span>2024</span></div>
    </section>
    <section className="q-auth-form-panel">
      <form className="q-auth-card" onSubmit={login} aria-labelledby="q-login-heading">
        <div className="q-auth-mobile-brand"><span className="q-auth-logo"><Play size={19} fill="currentColor" aria-hidden="true"/></span><span>Grand Line</span></div>
        <div className="q-auth-intro"><h1 id="q-login-heading">Welcome back</h1><p>Your favorites are waiting. Log in with your private access details.</p></div>
        <div className="q-auth-field"><label htmlFor="q-login-id">Access ID</label><input id="q-login-id" autoComplete="username" placeholder="Enter your access ID" value={id} onChange={e=>setId(e.target.value)} required maxLength={32}/></div>
        <div className="q-auth-field"><label htmlFor="q-login-password">Password</label><div className="q-password-wrap"><input id="q-login-password" type={showPassword?'text':'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="q-password-toggle" type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></div>
        {sessionError&&<div className="q-session-error" role="status">{sessionError}<button type="button" onClick={refreshUser}>Retry</button></div>}
        {error&&<div className="q-auth-error" role="alert">{error}</div>}
        <button className="q-primary q-auth-submit" disabled={busy}>{busy?<><LoaderCircle className="spin" size={18} aria-hidden="true"/> Signing in…</>:'Log in'}</button>
        <p className="q-auth-access-note"><ShieldCheck size={18} aria-hidden="true"/><span>By invitation only. Ask the owner for an access ID if you don't have one yet.</span></p>
        <p className="q-auth-privacy-note">For service analytics, Grand Line records approximate sign-in location and device details, plus estimated active-player time. Location may be unavailable or imprecise.</p>
      </form>
      <span className="q-auth-bottom-note">A place for your next favorite story.</span>
    </section>
  </main>;

  if(user&&user.role!=='admin'&&Date.now()<1794767400000)return <MaintenanceScreen/>;
    if(user&&!selectedProfile)return <ProfileGate onChoose={setSelectedProfile} onLogout={logout}/>;
  const sessionNotice=sessionError?<div className="q-session-error" role="status"><span>{sessionError}</span><button type="button" onClick={refreshUser}>Retry</button></div>:null;
  const adminPanel=showAdmin&&user.role==='admin'?<section className="q-admin-panel" aria-labelledby="q-admin-heading">
    <div className="q-admin-topline"><div><h1 id="q-admin-heading">Access management</h1><p>Invite your people and manage their accounts.</p></div><div className="q-admin-top-actions"><button className="q-admin-refresh q-secondary" onClick={()=>loadMembers().catch(e=>setAdminError(e.message))} disabled={membersLoading}>{membersLoading&&<LoaderCircle className="spin" size={16} aria-hidden="true"/>} Refresh</button><button className="q-admin-close" onClick={()=>setShowAdmin(false)} aria-label="Close access management"><X size={20}/></button></div></div>
    <div className="q-admin-stats" aria-label="Account overview"><article className="q-admin-stat"><span>Total members</span><strong>{members.length}</strong></article><article className="q-admin-stat"><span>Enabled accounts</span><strong className="q-stat-active">{activeCount}</strong></article><article className="q-admin-stat"><span>Online now</span><strong className="q-stat-online">{onlineCount}</strong><small>Active in the last 90 seconds</small></article><article className="q-admin-stat"><span>Disabled accounts</span><strong className="q-stat-disabled">{disabledCount}</strong></article><article className="q-admin-stat"><span>Never signed in</span><strong>{neverSeenCount}</strong></article><article className="q-admin-stat"><span>Inactive 30+ days</span><strong>{staleCount}</strong></article></div>
    {adminError&&<p className="q-auth-error" role="alert">{adminError}</p>}{adminMessage&&<p className="q-admin-success" role="status">{adminMessage}</p>}
    <div className="q-admin-workspace">
      <section className="q-admin-create-card" aria-labelledby="q-create-heading"><div className="q-admin-section-title"><span className="q-admin-section-icon"><Plus size={21} aria-hidden="true"/></span><div><h2 id="q-create-heading">Invite someone</h2><p>Create their private account.</p></div></div>
        <form className="q-admin-create" onSubmit={createMember}>
          <div className="q-admin-field"><label htmlFor="q-new-id">Access ID</label><input id="q-new-id" placeholder="e.g. alex_01" value={newId} onChange={e=>setNewId(e.target.value.toLowerCase())} minLength={3} maxLength={32} pattern="[a-zA-Z0-9._-]{3,32}" autoComplete="off" aria-describedby="q-new-id-hint" required/><small id="q-new-id-hint">3–32 letters, numbers, dots, underscores or hyphens.</small></div>
          <div className="q-admin-field"><label htmlFor="q-new-password">Initial password</label><div className="q-admin-password-wrap"><input id="q-new-password" placeholder="At least 12 characters" type={showNewPassword?'text':'password'} value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={12} maxLength={128} autoComplete="new-password" aria-describedby="q-new-password-hint" required/><button type="button" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?'Hide initial password':'Show initial password'} aria-pressed={showNewPassword}>{showNewPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div><div className="q-admin-password-tools"><button type="button" onClick={generateInvitePassword}>Generate secure password</button>{newPassword&&<button type="button" onClick={()=>copyPassword(newPassword)}>Copy password</button>}</div><small id="q-new-password-hint">Share it privately with the person you're inviting.</small></div>
          <button className="q-admin-create-submit q-primary" disabled={busyAction==='create'}>{busyAction==='create'?<><LoaderCircle className="spin" size={16} aria-hidden="true"/> Creating…</>:<><Plus size={17} aria-hidden="true"/> Create account</>}</button>
        </form>
      </section>
      <section className="q-admin-members-card" aria-labelledby="q-members-heading"><div className="q-admin-members-head"><div><h2 id="q-members-heading">Members</h2><p>View account details and manage access.</p></div><span className="q-admin-count">{visibleMembers.length} shown</span></div>
        <div className="q-admin-toolbar"><input aria-label="Search members" placeholder="Search by access ID" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/><select aria-label="Filter members" value={memberFilter} onChange={e=>setMemberFilter(e.target.value)}><option value="all">All accounts</option><option value="enabled">Enabled only</option><option value="disabled">Disabled only</option><option value="online">Online now</option><option value="never">Never signed in</option><option value="stale">Inactive 30+ days</option></select><select aria-label="Filter by role" value={memberRole} onChange={e=>setMemberRole(e.target.value)}><option value="all">All roles</option><option value="viewer">Viewers</option><option value="admin">Admins</option></select><select aria-label="Sort members" value={memberSort} onChange={e=>setMemberSort(e.target.value)}><option value="recent">Newest first</option><option value="oldest">Oldest first</option><option value="name">Access ID A–Z</option><option value="online">Online first</option></select><button type="button" className="q-admin-export" onClick={exportMembers}>Export CSV</button></div>
        <div className="q-admin-bulkbar"><label><input type="checkbox" checked={selectableMembers.length>0&&selectableMembers.every(member=>selectedMembers.includes(member.username))} onChange={toggleAllVisible}/> Select visible ({selectableMembers.length})</label><span>{selectedMembers.length} selected</span><button type="button" onClick={selectInactiveMembers}>Select inactive 30+ days</button><button type="button" onClick={exportSelectedMembers} disabled={!selectedMembers.length}>Export selected</button><button type="button" onClick={()=>bulkSetAccess(true)} disabled={!selectedMembers.length||busyAction==='bulk'}>Enable selected</button><button type="button" className="q-admin-danger" onClick={()=>bulkSetAccess(false)} disabled={!selectedMembers.length||busyAction==='bulk'}>Disable selected</button><button type="button" onClick={()=>setSelectedMembers([])} disabled={!selectedMembers.length}>Clear</button></div>
        {membersLoading?<div className="q-admin-empty" role="status"><LoaderCircle className="spin" size={22} aria-hidden="true"/><p>Loading member list…</p></div>:visibleMembers.length===0?<div className="q-admin-empty"><ShieldCheck size={27} aria-hidden="true"/><h3>{members.length===0?'No accounts yet':'No matching accounts'}</h3><p>{members.length===0?'Create an account to invite someone.':'Try another search or filter.'}</p></div>:
        <div className="q-admin-list">{visibleMembers.map(member=><article className="q-admin-member" key={member.username}>
          <div className="q-admin-member-main">{member.role!=='admin'&&<input className="q-admin-select-member" type="checkbox" aria-label={`Select ${member.username}`} checked={selectedMembers.includes(member.username)} onChange={()=>toggleMemberSelection(member.username)}/>}<span className="q-admin-avatar" aria-hidden="true">{member.username.slice(0,1).toUpperCase()}</span><div className="q-admin-member-identity"><h3>{member.username}</h3><span>{member.role==='admin'?'Administrator':'Viewer'}</span>{member.created_at&&<small>Added {new Date(member.created_at).toLocaleDateString()}</small>}<details className="q-admin-details"><summary>Account details</summary><dl><div><dt>Created</dt><dd>{member.created_at?new Date(member.created_at).toLocaleString():'Unknown'}</dd></div><div><dt>Last activity</dt><dd>{member.last_seen?new Date(member.last_seen).toLocaleString():'Never signed in'}</dd></div><div><dt>Account age</dt><dd>{member.created_at?`${Math.max(0,Math.floor((Date.now()-new Date(member.created_at).getTime())/86400000))} days`:'Unknown'}</dd></div></dl></details></div><div className="q-admin-member-statuses"><span className={member.active?'q-admin-status is-active':'q-admin-status is-disabled'}><i aria-hidden="true"/>{member.active?'Enabled':'Disabled'}</span><span className={isOnline(member)?'q-admin-presence is-online':'q-admin-presence'}><i aria-hidden="true"/>{isOnline(member)?'Online':'Offline'}</span></div></div>
          <div className="q-admin-member-actions"><button className="q-admin-copy" onClick={()=>copyAccessId(member.username)} aria-label={`Copy access ID for ${member.username}`}>Copy ID</button>{member.role!=='admin'&&<><button onClick={()=>setResetTarget(resetTarget===member.username?'':member.username)} aria-expanded={resetTarget===member.username}>Reset password</button><button className={member.active?'q-admin-danger':'q-admin-enable'} onClick={()=>updateMember(member.username,{active:!member.active})} disabled={busyAction===member.username||busyAction===`logout:${member.username}`}>{busyAction===member.username?'Saving…':member.active?'Disable access':'Enable access'}</button><button className="q-admin-danger" onClick={()=>forceLogoutMember(member.username)} disabled={busyAction===`logout:${member.username}`||busyAction===member.username} title={`Log out ${member.username} from every device`}>{busyAction===`logout:${member.username}`?<><LoaderCircle className="spin" size={15}/> Logging out…</>:<><LogOut size={15}/> Log out all devices</>}</button></>}</div>
          {member.role!=='admin'&&<AdminContentManager username={member.username}/>}
          {resetTarget===member.username&&member.role!=='admin'&&<form className="q-admin-reset" onSubmit={e=>{e.preventDefault();updateMember(member.username,{password:resetPassword});}}><div className="q-admin-field"><label htmlFor={`q-reset-${member.username}`}>New password</label><input id={`q-reset-${member.username}`} type={showResetPassword?"text":"password"} value={resetPassword} onChange={e=>setResetPassword(e.target.value)} minLength={12} maxLength={128} placeholder="At least 12 characters" autoComplete="new-password" required/></div><div className="q-admin-password-tools"><button type="button" onClick={generateResetPassword}>Generate password</button><button type="button" onClick={()=>setShowResetPassword(value=>!value)}>{showResetPassword?"Hide password":"Show password"}</button>{resetPassword&&<button type="button" onClick={()=>copyPassword(resetPassword)}>Copy password</button>}</div><div className="q-admin-password-tools"><button type="button" onClick={generateResetPassword}>Generate password</button><button type="button" onClick={()=>setShowResetPassword(value=>!value)}>{showResetPassword?"Hide password":"Show password"}</button>{resetPassword&&<button type="button" onClick={()=>copyPassword(resetPassword)}>Copy password</button>}</div><div className="q-admin-reset-actions"><button className="q-primary" disabled={busyAction===member.username||resetPassword.length<12}>{busyAction===member.username?'Saving…':'Save password'}</button><button type="button" className="q-admin-cancel" onClick={()=>{setResetTarget('');setResetPassword('');}}>Cancel</button></div></form>}
        </article>)}</div>}
      </section>
    </div>
    <AdminPanelErrorBoundary><AdminAnalytics /></AdminPanelErrorBoundary>
    <div className="q-admin-utility-row"><button type="button" onClick={()=>{setMemberSearch('');setMemberFilter('all');setMemberRole('all');setMemberSort('recent');setSelectedMembers([]);}}>Reset all filters</button></div><p className="q-admin-footnote"><ShieldCheck size={17} aria-hidden="true"/><span>Existing passwords are kept private. Use a password reset to help someone regain access. Account details are based on recorded sign-in activity.</span></p>
  </section>:null;
  return <><button type="button" onClick={()=>setSelectedProfile(null)} title="Switch profile" style={{position:'fixed',right:16,top:12,zIndex:120,background:'#1b2231',border:'1px solid #52617a',borderRadius:999,padding:'8px 12px',color:'#fff',display:'flex',alignItems:'center',gap:8}}><span style={{width:22,height:22,borderRadius:7,display:'grid',placeItems:'center',background:'#2856a6',fontWeight:800}}>{selectedProfile.name.slice(0,1).toUpperCase()}</span>{selectedProfile.name} · Switch</button><App key={(user.userId||user.id)+':'+selectedProfile.id} user={user} profile={selectedProfile} onSwitchProfile={()=>setSelectedProfile(null)} onLogout={logout} onManageAccess={user.role==='admin'?()=>setShowAdmin(true):undefined} onCloseAdmin={()=>setShowAdmin(false)} adminOpen={showAdmin&&user.role==='admin'} sessionNotice={sessionNotice} adminPanel={adminPanel}/></>;
}
