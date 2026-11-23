import React,{useEffect,useState} from 'react';
import {LoaderCircle,Plus,Play,LogOut,Lock,KeyRound,Trash2,ShieldCheck,ArrowLeft} from 'lucide-react';

const colors={blue:'#2856a6',purple:'#873b9c',green:'#267b69',orange:'#b66a2b',pink:'#b34f82',red:'#a63d42'};
export default function ProfileGate({onChoose,onLogout}){
  const [profiles,setProfiles]=useState([]),[loading,setLoading]=useState(true),[name,setName]=useState(''),[error,setError]=useState('');
  const [unlockTarget,setUnlockTarget]=useState(null),[unlockPassword,setUnlockPassword]=useState('');
  const [manageOpen,setManageOpen]=useState(false),[passwordTarget,setPasswordTarget]=useState(null),[newPassword,setNewPassword]=useState('');
  const [busy,setBusy]=useState(false),[mainAccessToken,setMainAccessToken]=useState(''),[manageUnlock,setManageUnlock]=useState(false),[mainPassword,setMainPassword]=useState('');
  const main=profiles.find(profile=>profile.isPrimary);
  const beginManage=()=>{
    setError('');setManageOpen(!main.hasPassword);setManageUnlock(Boolean(main.hasPassword));setUnlockTarget(main.hasPassword?main:null);setUnlockPassword('');
  };
  const load=async()=>{setLoading(true);setError('');try{const response=await fetch('/api/profiles',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load profiles.');setProfiles(data.profiles||[]);}catch(e){setError(e.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  const unlock=async(profile,password='')=>{
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action:'unlock',profileId:profile.id,password})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not unlock profile.');
      if(manageUnlock&&profile.isPrimary){setMainAccessToken(data.token);setManageOpen(true);setUnlockTarget(null);setManageUnlock(false);}
      else onChoose({...profile,accessToken:data.token});
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const create=async event=>{
    event.preventDefault();setError('');
    const normalizedName=name.trim().toLocaleLowerCase();
    if(profiles.some(profile=>profile.name.trim().toLocaleLowerCase()===normalizedName)){
      setError('That profile name already exists. Choose a different name.');return;
    }
    setBusy(true);
    try{
      const response=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json','X-Profile-Access':mainAccessToken},credentials:'same-origin',body:JSON.stringify({name,actorProfileId:main?.id})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not create profile.');
      setProfiles(current=>[...current,data.profile]);setName('');setManageOpen(false);
      await unlock(data.profile,'');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const setupMainPassword=async event=>{
    event.preventDefault();setError('');setBusy(true);
    try{
      const response=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action:'set-main-password',profileId:main.id,password:mainPassword})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not secure Main Profile.');
      setProfiles(current=>current.map(profile=>profile.id===main.id?{...profile,hasPassword:true}:profile));setMainPassword('');setMainAccessToken('');setManageOpen(false);setError('Main Profile secured. Unlock it with your new password to manage profiles.');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const setProfilePassword=async event=>{
    event.preventDefault();if(!passwordTarget)return;setError('');setBusy(true);
    try{
      const response=await fetch('/api/profiles',{method:'PATCH',headers:{'Content-Type':'application/json','X-Profile-Access':mainAccessToken},credentials:'same-origin',body:JSON.stringify({profileId:passwordTarget.id,actorProfileId:main?.id,password:newPassword})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not set profile password.');
      setProfiles(current=>current.map(profile=>profile.id===passwordTarget.id?data.profile:profile));setPasswordTarget(null);setNewPassword('');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const remove=async profile=>{
    if(!window.confirm(`Delete the profile “${profile.name}”? Its watch history and watchlist will also be deleted.`))return;
    setError('');setBusy(true);
    try{
      const response=await fetch('/api/profiles',{method:'DELETE',headers:{'Content-Type':'application/json','X-Profile-Access':mainAccessToken},credentials:'same-origin',body:JSON.stringify({profileId:profile.id,actorProfileId:main?.id})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not delete profile.');
      setProfiles(current=>current.filter(item=>item.id!==profile.id));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  return <main className="q-auth-screen" style={{display:'block',padding:'clamp(24px,5vw,64px)',minHeight:'100svh'}}><section style={{maxWidth:900,margin:'0 auto',paddingTop:30}}>
    <div className="q-auth-mobile-brand" style={{justifyContent:'center',marginBottom:12}}><span className="q-auth-logo"><Play size={19} fill="currentColor"/></span><span>Grand Line</span></div>
    <h1 style={{textAlign:'center',marginBottom:8}}>Who's watching?</h1><p style={{textAlign:'center',color:'var(--q-muted)',marginBottom:34}}>Choose a profile to continue.</p>
    {error&&<p className="q-auth-error" role="alert">{error}</p>}
    {loading?<div className="q-auth-loading"><LoaderCircle className="spin" size={24}/><p>Loading profiles…</p></div>:<>
      {!manageOpen?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:18}}>
        {profiles.map(profile=><button key={profile.id} type="button" onClick={()=>profile.hasPassword?(setUnlockTarget(profile),setUnlockPassword('')):unlock(profile,'')} style={{border:0,background:'transparent',padding:8,display:'grid',justifyItems:'center',gap:10,color:'inherit'}}>
          <span style={{width:'min(100%,150px)',aspectRatio:'1',borderRadius:14,display:'grid',placeItems:'center',fontSize:52,fontWeight:800,color:'#fff',background:colors[profile.avatar]||colors.blue,position:'relative'}}>{profile.name.slice(0,1).toUpperCase()}{profile.hasPassword&&<Lock size={19} style={{position:'absolute',right:10,bottom:10}}/>}</span><strong>{profile.name}</strong>{profile.isPrimary?<small><ShieldCheck size={13} style={{display:'inline',verticalAlign:'middle'}}/> Main Profile</small>:profile.isKids&&<small>Kids</small>}
        </button>)}
        {main&&<button type="button" onClick={beginManage} disabled={profiles.length>=5} aria-label="Add new profile" style={{border:0,background:'transparent',padding:8,display:'grid',justifyItems:'center',alignContent:'start',gap:10,color:'inherit',cursor:profiles.length>=5?'not-allowed':'pointer',opacity:profiles.length>=5?.5:1}}>
          <span style={{width:'min(100%,150px)',aspectRatio:'1',borderRadius:14,display:'grid',placeItems:'center',fontSize:42,color:'var(--q-muted)',background:'rgba(40,86,166,.12)',border:'2px dashed var(--q-border,#52648c)'}}><Plus size={38}/></span><strong>Add profile</strong><small>{profiles.length>=5?'Profile limit reached':'Create another profile'}</small>
        </button>}
      </div>:<section style={{maxWidth:520,margin:'0 auto',display:'grid',gap:18}}>
        <button className="q-secondary" onClick={()=>setManageOpen(false)}><ArrowLeft size={16}/> Back to profiles</button>
        <h2>Manage profiles</h2><p style={{color:'var(--q-muted)'}}>Only the Main Profile can manage other profiles.</p>
        {!main?.hasPassword?<form onSubmit={setupMainPassword} style={{display:'grid',gap:10}}><h3>Secure your Main Profile first</h3><p style={{color:'var(--q-muted)'}}>Set a private owner password before sharing this account. Anyone who knows it can manage the other profiles.</p><label htmlFor="q-main-profile-password">Main Profile password (8–128 characters)</label><input id="q-main-profile-password" type="password" autoComplete="new-password" value={mainPassword} onChange={e=>setMainPassword(e.target.value)} minLength={8} maxLength={128} required/><button className="q-primary" disabled={busy||mainPassword.length<8}>{busy?'Saving…':'Secure Main Profile'}</button></form>:<>
        <form onSubmit={create} style={{display:'grid',gap:10}}><label htmlFor="q-new-profile">Add a profile</label><input id="q-new-profile" value={name} onChange={e=>setName(e.target.value)} placeholder="Profile name" maxLength={32} required/><button className="q-secondary" disabled={!name.trim()||busy}><Plus size={16}/> Add profile</button></form>
        <div style={{display:'grid',gap:10}}>{profiles.filter(profile=>!profile.isPrimary).map(profile=><article key={profile.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:12,border:'1px solid var(--q-border,#344054)',borderRadius:12}}><div><strong>{profile.name}</strong><small style={{display:'block',color:'var(--q-muted)'}}>{profile.hasPassword?'Password protected':'No password'} </small></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="q-secondary" onClick={()=>{setPasswordTarget(profile);setNewPassword('');}}><KeyRound size={15}/>{profile.hasPassword?'Change password':'Add password'}</button><button className="q-secondary" onClick={()=>remove(profile)} disabled={busy} aria-label={`Delete ${profile.name}`}><Trash2 size={15}/></button></div></article>)}</div>
        {profiles.filter(profile=>!profile.isPrimary).length===0&&<p style={{color:'var(--q-muted)'}}>No secondary profiles yet.</p>}
        </>}
      </section>}
      {unlockTarget&&<form onSubmit={event=>{event.preventDefault();unlock(unlockTarget,unlockPassword);}} style={{maxWidth:420,margin:'28px auto 0',padding:20,border:'1px solid var(--q-border,#344054)',borderRadius:14,display:'grid',gap:12}}>
        <h2>Unlock {unlockTarget.name}</h2><label htmlFor="q-profile-password">Profile password</label><input id="q-profile-password" type="password" autoComplete="current-password" value={unlockPassword} onChange={e=>setUnlockPassword(e.target.value)} required minLength={8}/><button className="q-primary" disabled={busy||unlockPassword.length<8}>{busy?'Unlocking…':'Unlock profile'}</button><button type="button" className="q-secondary" onClick={()=>{setUnlockTarget(null);setManageUnlock(false);}}>Cancel</button>
      </form>}
      {passwordTarget&&<form onSubmit={setProfilePassword} style={{maxWidth:420,margin:'28px auto 0',padding:20,border:'1px solid var(--q-border,#344054)',borderRadius:14,display:'grid',gap:12}}>
        <h2>{passwordTarget.hasPassword?'Change':'Set'} password · {passwordTarget.name}</h2><label htmlFor="q-set-profile-password">New password (8–128 characters)</label><input id="q-set-profile-password" type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength={8} maxLength={128}/><button className="q-primary" disabled={busy||newPassword.length<8}>{busy?'Saving…':'Save password'}</button><button type="button" className="q-secondary" onClick={()=>setPasswordTarget(null)}>Cancel</button>
      </form>}
    </>}
    <div style={{display:'flex',justifyContent:'center',gap:12,marginTop:34,flexWrap:'wrap'}}>{main&&<button className="q-secondary" onClick={beginManage}><ShieldCheck size={16}/> Manage profiles</button>}<button className="q-secondary" onClick={onLogout}><LogOut size={16}/> Log out</button></div>
  </section></main>;
}
