import React,{useEffect,useState} from 'react';
import {LoaderCircle,Plus,Play,LogOut} from 'lucide-react';

const colors={blue:'#2856a6',purple:'#873b9c',green:'#267b69',orange:'#b66a2b',pink:'#b34f82',red:'#a63d42'};
export default function ProfileGate({onChoose,onLogout}){
  const [profiles,setProfiles]=useState([]),[loading,setLoading]=useState(true),[name,setName]=useState(''),[error,setError]=useState('');
  const load=async()=>{setLoading(true);setError('');try{const response=await fetch('/api/profiles',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load profiles.');setProfiles(data.profiles||[]);}catch(e){setError(e.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  const create=async event=>{event.preventDefault();setError('');try{const response=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({name})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not create profile.');setProfiles(current=>[...current,data.profile]);setName('');onChoose(data.profile);}catch(e){setError(e.message);}};
  return <main className="q-auth-screen" style={{display:'block',padding:'clamp(24px,5vw,64px)',minHeight:'100svh'}}><section style={{maxWidth:900,margin:'0 auto',paddingTop:30}}>
    <div className="q-auth-mobile-brand" style={{justifyContent:'center',marginBottom:12}}><span className="q-auth-logo"><Play size={19} fill="currentColor"/></span><span>Grand Line</span></div>
    <h1 style={{textAlign:'center',marginBottom:8}}>Who's watching?</h1><p style={{textAlign:'center',color:'var(--q-muted)',marginBottom:34}}>Choose a profile to continue.</p>
    {error&&<p className="q-auth-error" role="alert">{error}</p>}
    {loading?<div className="q-auth-loading"><LoaderCircle className="spin" size={24}/><p>Loading profiles…</p></div>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:18}}>
      {profiles.map(profile=><button key={profile.id} type="button" onClick={()=>onChoose(profile)} style={{border:0,background:'transparent',padding:8,display:'grid',justifyItems:'center',gap:10}}>
        <span style={{width:'min(100%,150px)',aspectRatio:'1',borderRadius:14,display:'grid',placeItems:'center',fontSize:52,fontWeight:800,color:'#fff',background:colors[profile.avatar]||colors.blue}}>{profile.name.slice(0,1).toUpperCase()}</span><strong>{profile.name}</strong>{profile.isKids&&<small>Kids</small>}
      </button>)}
      {profiles.length<5&&<form onSubmit={create} style={{display:'grid',alignContent:'center',gap:10,padding:10}}><label htmlFor="q-new-profile">Add profile</label><input id="q-new-profile" value={name} onChange={e=>setName(e.target.value)} placeholder="Profile name" maxLength={32} required/><button className="q-secondary" disabled={!name.trim()}><Plus size={16}/> Create</button></form>}
    </div>}
    <div style={{display:'flex',justifyContent:'center',marginTop:34}}><button className="q-secondary" onClick={onLogout}><LogOut size={16}/> Log out</button></div>
  </section></main>;
}
