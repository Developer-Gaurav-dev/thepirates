import React, {useEffect, useMemo, useState} from 'react';

const LANGUAGES='en,hi,ta,te,ml,bn,mr,kn,ja,ko,zh,es,fr,de,it,pt,ar'.split(',');
const COUNTRIES='IN,US,GB,JP,KR,CN,FR,DE,IT,ES,CA,AU'.split(',').map(x=>x.toLowerCase());
const downloadJson=(name,data)=>{
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);
};

export default function AdminContentManager({username}) {
  const [open,setOpen]=useState(false),[tab,setTab]=useState('rules');
  const [rules,setRules]=useState([]),[settings,setSettings]=useState({maxRating:'',languages:[],countries:[]}),[expiresAt,setExpiresAt]=useState('');
  const [globalRules,setGlobalRules]=useState([]),[auditEvents,setAuditEvents]=useState([]),[collections,setCollections]=useState([]),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
  const [error,setError]=useState(''),[message,setMessage]=useState('');
  const [type,setType]=useState('genre'),[value,setValue]=useState(''),[effect,setEffect]=useState('deny');
  const [preview,setPreview]=useState({name:'',tmdbId:'',mediaType:'movie',genres:'',language:'en',country:'in',certification:''});
  const [spotlightDraft,setSpotlightDraft]=useState({enabled:true,pinned_ids:[],excluded_ids:[],starts_at:'',ends_at:'',mood:'all'});
  const [spotlightSaving,setSpotlightSaving]=useState(false);
  const [spotlightIds,setSpotlightIds]=useState({pinned:'',excluded:''});

  useEffect(()=>{
    if(!open)return;
    let alive=true;setLoading(true);setError('');setMessage('');
    fetch('/api/auth/permissions?username='+encodeURIComponent(username),{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load content rules.');return data;})
      .then(data=>{if(!alive)return;setRules(data.rules||[]);setGlobalRules(data.globalRules||[]);
        setSettings({maxRating:data.settings?.maxRating||'',languages:data.settings?.languages||[],countries:data.settings?.countries||[]});
        setExpiresAt(data.expiresAt?new Date(data.expiresAt).toISOString().slice(0,16):'');})
      .catch(err=>{if(alive)setError(err.message);}).finally(()=>{if(alive)setLoading(false);});
    return ()=>{alive=false;};
  },[open,username]);

  useEffect(()=>{
    if(!open||!['global','audit'].includes(tab))return;
    let alive=true;
    const url=tab==='global'?'/api/admin/content':'/api/admin/audit';
    fetch(url,{credentials:'same-origin',cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not load admin data.');return d;})
      .then(d=>{if(!alive)return;if(tab==='global')setGlobalRules(d.rules||[]);else setAuditEvents(d.events||[]);})
      .catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;};
  },[open,tab]);

  useEffect(()=>{
    if(!open||tab!=='spotlight')return;
    let alive=true;
    fetch('/api/spotlight-config',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load Spotlight settings.');return data.config;})
      .then(config=>{if(!alive||!config)return;setSpotlightDraft({...config,starts_at:config.starts_at?new Date(config.starts_at).toISOString().slice(0,16):'',ends_at:config.ends_at?new Date(config.ends_at).toISOString().slice(0,16):''});setSpotlightIds({pinned:(config.pinned_ids||[]).join(', '),excluded:(config.excluded_ids||[]).join(', ')});})
      .catch(error=>{if(alive)setError(error.message);});
    return()=>{alive=false;};
  },[open,tab]);
  const saveSpotlight=async()=>{
    setSpotlightSaving(true);setError('');setMessage('');
    try{
      const parse=value=>value.split(',').map(item=>item.trim()).filter(Boolean);
      const payload={...spotlightDraft,pinned_ids:parse(spotlightIds.pinned),excluded_ids:parse(spotlightIds.excluded),starts_at:spotlightDraft.starts_at?new Date(spotlightDraft.starts_at).toISOString():null,ends_at:spotlightDraft.ends_at?new Date(spotlightDraft.ends_at).toISOString():null};
      const response=await fetch('/api/spotlight-config',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not save Spotlight settings.');
      setSpotlightDraft({...data.config,starts_at:data.config.starts_at?new Date(data.config.starts_at).toISOString().slice(0,16):'',ends_at:data.config.ends_at?new Date(data.config.ends_at).toISOString().slice(0,16):''});
      setMessage('Spotlight settings saved.');
    }catch(error){setError(error.message);}finally{setSpotlightSaving(false);}
  };
  const saveGlobal=async()=>{
    setSaving(true);setError('');setMessage('');
    try{const r=await fetch('/api/admin/content',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:globalRules})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save global rules.');setMessage('Saved '+d.count+' global rules.');}
    catch(e){setError(e.message);}finally{setSaving(false);}
  };
  const addGlobal=()=>{
    const clean=value.trim();if(!clean)return;
    if(globalRules.some(r=>r.rule_type===type&&r.rule_value.toLowerCase()===clean.toLowerCase()&&r.effect===effect)){setError('That global rule already exists.');return;}
    setGlobalRules(old=>[...old,{rule_type:type,rule_value:clean,effect,active:true}]);setValue('');setMessage('');
  };
  const loadCollections=async()=>{try{const r=await fetch('/api/admin/collections',{credentials:'same-origin',cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not load collections.');setCollections(d.collections||[]);}catch(e){setError(e.message);}};
  const saveCollection=async()=>{
    const name=window.prompt('Name for the new collection');if(!name)return;const raw=window.prompt('TMDb items, e.g. movie:550,tv:1399. Leave empty for an empty collection.','');if(raw===null)return;const items=raw.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const m=x.match(/^(movie|tv):([1-9]\\d{0,11})$/);return m?{mediaType:m[1],tmdbId:m[2]}:null;});if(items.some(x=>!x)){setError('Use movie:550 or tv:1399, separated by commas.');return;}
    try{const r=await fetch('/api/admin/collections',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,items})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not create collection.');setCollections(old=>[d.collection,...old]);setMessage('Created collection '+d.collection.name+'.');}
    catch(e){setError(e.message);}
  };
  const addRule=()=>{
    const clean=value.trim();if(!clean)return;
    if(type==='media_type'&&!['movie','tv'].includes(clean)){setError('Choose Movies or TV shows.');return;}
    if(['title','tmdbid'].includes(type)&&!/^[1-9]\d{0,11}$/.test(clean)){setError('Enter a numeric TMDb ID, for example 550.');return;}
    if(type==='language'&&!/^[a-z]{2,3}$/i.test(clean)){setError('Use a 2–3 letter language code.');return;}
    if(type==='country'&&!/^[a-z]{2}$/i.test(clean)){setError('Use a 2-letter country code.');return;}
    if(rules.some(rule=>rule.rule_type===type&&rule.rule_value.toLowerCase()===clean.toLowerCase()&&rule.effect===effect)){setError('That rule already exists.');return;}
    if(rules.length>=200){setError('The limit is 200 rules per account.');return;}
    setRules(current=>[...current,{rule_type:type,rule_value:clean,effect}]);setValue('');setError('');setMessage('');
  };

  const save=async()=>{
    setSaving(true);setError('');setMessage('');
    try{
      const response=await fetch('/api/auth/permissions?username='+encodeURIComponent(username),{
        method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',
        body:JSON.stringify({rules:rules.map(({rule_type,rule_value,effect})=>({rule_type,rule_value,effect})),settings,
          expiresAt:expiresAt?new Date(expiresAt).toISOString():null})
      });
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not save content rules.');
      setMessage('Saved '+data.count+' rule(s) and member restrictions.');
    }catch(err){setError(err.message);}finally{setSaving(false);}
  };

  const toggleValue=(key,item)=>setSettings(current=>({...current,[key]:current[key].includes(item)?current[key].filter(x=>x!==item):[...current[key],item]}));
  const previewResult=useMemo(()=>{
    const title={name:preview.name,tmdbId:preview.tmdbId,mediaType:preview.mediaType,genres:preview.genres.split(',').map(x=>x.trim()).filter(Boolean),
      language:preview.language,country:preview.country,certification:preview.certification};
    const activeGlobal=globalRules.filter(r=>r.active!==false);
    const match=r=>r.rule_type==='media_type'?r.rule_value===title.mediaType:
      ['title','tmdbid'].includes(r.rule_type)?r.rule_value===title.tmdbId:
      r.rule_type==='genre'?title.genres.some(g=>g.toLowerCase()===r.rule_value.toLowerCase()):
      r.rule_type==='language'?title.language.toLowerCase()===r.rule_value.toLowerCase():
      r.rule_type==='country'?title.country.toLowerCase().split(/[\s,]+/).includes(r.rule_value.toLowerCase()):false;
    let reasons=[];
    if(expiresAt&&new Date(expiresAt).getTime()<=Date.now())reasons.push('Member access has expired.');
    if(activeGlobal.some(r=>r.effect==='deny'&&match(r)))reasons.push('Blocked by a global rule.');
    const globalAllows=activeGlobal.filter(r=>r.effect==='allow');
    if(globalAllows.length&&!globalAllows.some(match))reasons.push('Not included in the global allowlist.');
    if(!rules.some(r=>r.effect==='allow'&&match(r)))reasons.push('No matching member allow rule.');
    if(rules.some(r=>r.effect==='deny'&&match(r)))reasons.push('Blocked by a member rule.');
    if(settings.languages.length&&!settings.languages.includes(title.language.toLowerCase()))reasons.push('Language is not allowed.');
    if(settings.countries.length&&!settings.countries.some(c=>title.country.toLowerCase().split(/[\s,]+/).includes(c)))reasons.push('Country is not allowed.');
    if(settings.maxRating){const ranks=title.mediaType==='tv'?['TV-Y','TV-Y7','TV-G','TV-PG','TV-14','TV-MA']:['G','PG','PG-13','R','NC-17'];const a=ranks.indexOf(title.certification.toUpperCase()),m=ranks.indexOf(settings.maxRating);if(a<0||m<0||a>m)reasons.push('Rating exceeds the limit or metadata is missing.');}
    return {allowed:reasons.length===0,reasons};
  },[preview,rules,settings,expiresAt,globalRules]);

  return <div className="q-admin-content-manager">
    <button type="button" className="q-admin-content-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close content manager':'Manage content'}</button>
    {open&&<section className="q-admin-content-editor" aria-label={'Content access for '+username}>
      <div className="q-admin-content-heading"><div><h4>CONTENT CONTROL · {username}</h4><p>Member-specific rules, restrictions and access preview. Block rules win.</p></div></div>
      <nav className="q-admin-content-tabs" aria-label="Content manager sections">
        {['rules','restrictions','preview','spotlight','global','audit','backup'].map(item=><button type="button" key={item} className={tab===item?'active':''} onClick={()=>setTab(item)}>{item}</button>)}
      </nav>
      {loading?<p className="q-admin-content-status">Loading saved rules…</p>:<>
        {tab==='rules'&&<>
          <p className="q-admin-content-note"><strong>Allowlist:</strong> Members need at least one matching Allow rule. Add Allow Movies/TV to grant broad access, then block selected content. Global blocks also apply.</p>
          <div className="q-admin-rule-builder">
            <select aria-label="Rule category" value={type} onChange={e=>setType(e.target.value)}>
              <option value="genre">Genre</option><option value="media_type">Media type</option><option value="title">Title (legacy ID)</option><option value="tmdbid">TMDb ID</option><option value="language">Original language</option><option value="country">Country</option>
            </select>
            {type==='media_type'?<select aria-label="Media type" value={value} onChange={e=>setValue(e.target.value)}><option value="">Choose type</option><option value="movie">Movies</option><option value="tv">TV shows</option></select>:
              <input aria-label="Rule value" value={value} onChange={e=>setValue(e.target.value)} placeholder={type==='genre'?'e.g. Horror':type==='tmdbid'?'e.g. 550':type==='title'?'e.g. movie:550':type==='language'?'e.g. hi':'e.g. in'}/>}
            <select aria-label="Rule action" value={effect} onChange={e=>setEffect(e.target.value)}><option value="allow">Allow</option><option value="deny">Block</option></select>
            <button type="button" onClick={addRule}>Add rule</button>
          </div>
          <div className="q-admin-rule-list">{rules.length?rules.map((rule,index)=><div className="q-admin-rule" key={rule.rule_type+'-'+rule.rule_value+'-'+rule.effect+'-'+index}>
            <span className={rule.effect==='deny'?'is-deny':'is-allow'}>{rule.effect==='deny'?'BLOCK':'ALLOW'}</span>
            <b>{({media_type:'Media',title:'Title',tmdbid:'TMDb ID',genre:'Genre',language:'Language',country:'Country'})[rule.rule_type]||rule.rule_type}</b>
            <code>{rule.rule_value}</code><button type="button" onClick={()=>setRules(current=>current.filter((_,i)=>i!==index))}>Remove</button>
          </div>):<p className="q-admin-content-empty">No rules saved. This member currently has no catalogue access.</p>}</div>
          <div className="q-admin-content-actions"><button type="button" onClick={()=>setRules([])}>Clear all</button></div>
        </>}
        {tab==='restrictions'&&<div className="q-admin-restrictions">
          <label>Maximum age rating
            <select value={settings.maxRating} onChange={e=>setSettings(s=>({...s,maxRating:e.target.value}))}>
              <option value="">No rating cap</option><optgroup label="Movies"><option>G</option><option>PG</option><option>PG-13</option><option>R</option><option>NC-17</option></optgroup><optgroup label="TV"><option>TV-Y</option><option>TV-Y7</option><option>TV-G</option><option>TV-PG</option><option>TV-14</option><option>TV-MA</option></optgroup>
            </select>
            <small>Titles with missing certification metadata are hidden when a cap is active.</small>
          </label>
          <label>Access expires
            <input type="datetime-local" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)}/>
            <small>Leave empty for no expiry. Use this for temporary access.</small>
          </label>
          <div><b>Allowed original languages</b><p className="q-admin-content-hint">No selections means all languages.</p><div className="q-admin-chip-grid">{LANGUAGES.map(code=><label key={code}><input type="checkbox" checked={settings.languages.includes(code)} onChange={()=>toggleValue('languages',code)}/>{code.toUpperCase()}</label>)}</div></div>
          <div><b>Allowed countries</b><p className="q-admin-content-hint">No selections means all countries.</p><div className="q-admin-chip-grid">{COUNTRIES.map(code=><label key={code}><input type="checkbox" checked={settings.countries.includes(code)} onChange={()=>toggleValue('countries',code)}/>{code.toUpperCase()}</label>)}</div></div>
        </div>}
        {tab==='preview'&&<div className="q-admin-preview">
          <p className="q-admin-content-hint">Test a title against this member's current unsaved rules.</p>
          <input placeholder="Title name (optional)" value={preview.name} onChange={e=>setPreview(p=>({...p,name:e.target.value}))}/>
          <div className="q-admin-rule-builder">
            <input placeholder="TMDb ID" value={preview.tmdbId} onChange={e=>setPreview(p=>({...p,tmdbId:e.target.value}))}/>
            <select value={preview.mediaType} onChange={e=>setPreview(p=>({...p,mediaType:e.target.value}))}><option value="movie">Movie</option><option value="tv">TV show</option></select>
          </div>
          <input placeholder="Genres, comma separated" value={preview.genres} onChange={e=>setPreview(p=>({...p,genres:e.target.value}))}/>
          <div className="q-admin-rule-builder"><input placeholder="Language code" value={preview.language} onChange={e=>setPreview(p=>({...p,language:e.target.value}))}/><input placeholder="Country code" value={preview.country} onChange={e=>setPreview(p=>({...p,country:e.target.value}))}/><input placeholder="Certification" value={preview.certification} onChange={e=>setPreview(p=>({...p,certification:e.target.value}))}/></div>
          <div className={previewResult.allowed?'q-admin-preview-result allowed':'q-admin-preview-result denied'}><b>{previewResult.allowed?'ALLOWED':'BLOCKED'}</b>{previewResult.reasons.map(reason=><span key={reason}>{reason}</span>)}</div>
        </div>}

        {tab==='spotlight'&&<section className="q-admin-spotlight-settings">
          <p className="q-admin-content-note">Control the global Netflix-style hero. Pinned IDs are shown first; excluded IDs never appear. Enter numeric TMDb IDs separated by commas.</p>
          <label className="q-admin-spotlight-toggle"><input type="checkbox" checked={spotlightDraft.enabled!==false} onChange={event=>setSpotlightDraft(value=>({...value,enabled:event.target.checked}))}/> Enable Spotlight for members</label>
          <label>Pinned titles (TMDb IDs)<input value={spotlightIds.pinned} onChange={event=>setSpotlightIds(value=>({...value,pinned:event.target.value}))} placeholder="e.g. 550, 693134, 94605"/></label>
          <label>Excluded titles (TMDb IDs)<input value={spotlightIds.excluded} onChange={event=>setSpotlightIds(value=>({...value,excluded:event.target.value}))} placeholder="e.g. 299534"/></label>
          <label>Default mood<select value={spotlightDraft.mood||'all'} onChange={event=>setSpotlightDraft(value=>({...value,mood:event.target.value}))}>{['all','action','comedy','romance','thriller','scifi','anime','family','chill'].map(value=><option key={value} value={value}>{value==='all'?'For You':value}</option>)}</select></label>
          <div className="q-admin-spotlight-schedule"><label>Starts at<input type="datetime-local" value={spotlightDraft.starts_at||''} onChange={event=>setSpotlightDraft(value=>({...value,starts_at:event.target.value}))}/></label><label>Ends at<input type="datetime-local" value={spotlightDraft.ends_at||''} onChange={event=>setSpotlightDraft(value=>({...value,ends_at:event.target.value}))}/></label></div>
          <p className="q-admin-content-hint">Leave schedule fields empty to run continuously. The schedule uses the server's local timestamp and is evaluated on every config fetch.</p>
          <div className="q-admin-content-actions"><button type="button" onClick={saveSpotlight} disabled={spotlightSaving}>{spotlightSaving?'Saving…':'Save Spotlight settings'}</button></div>
        </section>}
        {tab==='global'&&<>
          <p className="q-admin-content-note">Global rules affect every viewer. Any matching global Block overrides member allows. If global Allow rules exist, titles must match one.</p>
          <div className="q-admin-rule-builder">
            <select value={type} onChange={e=>setType(e.target.value)}><option value="genre">Genre</option><option value="media_type">Media type</option><option value="tmdbid">TMDb ID</option><option value="language">Language</option><option value="country">Country</option></select>
            {type==='media_type'?<select value={value} onChange={e=>setValue(e.target.value)}><option value="">Choose</option><option value="movie">Movies</option><option value="tv">TV</option></select>:<input value={value} onChange={e=>setValue(e.target.value)} placeholder="Rule value"/>}
            <select value={effect} onChange={e=>setEffect(e.target.value)}><option value="deny">Block</option><option value="allow">Allow</option></select><button type="button" onClick={addGlobal}>Add global</button>
          </div>
          <div className="q-admin-rule-list">{globalRules.map((r,i)=><div className="q-admin-rule" key={r.id||i}><span className={r.effect==='deny'?'is-deny':'is-allow'}>{r.effect.toUpperCase()}</span><b>{r.rule_type}</b><code>{r.rule_value}</code><button type="button" onClick={()=>setGlobalRules(old=>old.filter((_,n)=>n!==i))}>Remove</button></div>)}</div>
          <div className="q-admin-content-actions"><button type="button" onClick={saveGlobal} disabled={saving}>Save global rules</button></div>
        </>}
        {tab==='audit'&&<>
          <p className="q-admin-content-hint">Recent administrator content-control changes.</p>
          <div className="q-admin-rule-list">{auditEvents.map(event=><div className="q-admin-rule" key={event.id}><b>{event.action}</b><code>{event.target}</code><span>{event.actor_username}</span><small>{new Date(event.created_at).toLocaleString()}</small></div>)}</div>
          {!auditEvents.length&&<p className="q-admin-content-empty">No audit events yet.</p>}
          <button type="button" onClick={()=>{loadCollections();saveCollection();}}>Create collection</button><div className="q-admin-rule-list">{collections.map(col=><div className="q-admin-rule" key={col.id}><b>{col.name}</b><code>{(col.items||[]).length} titles</code><span>{col.active?'ACTIVE':'HIDDEN'}</span></div>)}</div>
        </>}
        {tab==='backup'&&<div className="q-admin-content-actions q-admin-backup-actions">
          <button type="button" onClick={()=>downloadJson('grand-line-'+username+'-permissions.json',{username,rules,settings,expiresAt})}>Export member rules</button>
          <label className="q-admin-import-button">Import member rules<input type="file" accept="application/json,.json" onChange={async e=>{try{const file=e.target.files?.[0];if(!file)return;const data=JSON.parse(await file.text());if(!Array.isArray(data.rules)||data.rules.length>200)throw new Error('Invalid rules file.');setRules(data.rules);setSettings({...settings,...(data.settings||{})});setExpiresAt(data.expiresAt?new Date(data.expiresAt).toISOString().slice(0,16):'');setMessage('Imported locally. Save to apply changes.');}catch(err){setError(err.message);}e.target.value='';}}/></label>
        </div>}
      </>}
      <div className="q-admin-content-actions"><button type="button" className="q-admin-content-save" disabled={saving||loading} onClick={save}>{saving?'Saving…':'Save all member controls'}</button></div>
      {error&&<p className="q-admin-content-error" role="alert">{error}</p>}{message&&<p className="q-admin-content-success" role="status">{message}</p>}
    </section>}
  </div>;
}
