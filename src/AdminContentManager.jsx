import React, {useEffect, useState} from 'react';

export default function AdminContentManager({username}) {
  const [open,setOpen]=useState(false);
  const [rules,setRules]=useState([]);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [type,setType]=useState('genre');
  const [value,setValue]=useState('');
  const [effect,setEffect]=useState('deny');

  useEffect(()=>{
    if(!open)return;
    let alive=true;
    setLoading(true);setError('');setMessage('');
    fetch('/api/auth/permissions?username='+encodeURIComponent(username),{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load content rules.');return data;})
      .then(data=>{if(alive)setRules(data.rules||[]);})
      .catch(err=>{if(alive)setError(err.message);})
      .finally(()=>{if(alive)setLoading(false);});
    return ()=>{alive=false;};
  },[open,username]);

  const addRule=()=>{
    const clean=value.trim();
    if(!clean)return;
    if(type==='media_type'&&!['movie','tv'].includes(clean)){setError('Choose Movies or TV shows.');return;}
    if(type==='title'&&!/^(movie|tv):([1-9]\\d{0,11}|tt\\d{6,12})$/.test(clean)){setError('Use movie:550 or tv:1399 (TMDb ID).');return;}
    if(rules.some(rule=>rule.rule_type===type&&rule.rule_value.toLowerCase()===clean.toLowerCase()&&rule.effect===effect)){setError('That rule already exists.');return;}
    if(rules.length>=200){setError('The limit is 200 rules per account.');return;}
    setRules(current=>[...current,{rule_type:type,rule_value:clean,effect}]);
    setValue('');setError('');setMessage('');
  };

  const save=async()=>{
    setSaving(true);setError('');setMessage('');
    try{
      const response=await fetch('/api/auth/permissions?username='+encodeURIComponent(username),{
        method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',
        body:JSON.stringify({rules:rules.map(({rule_type,rule_value,effect})=>({rule_type,rule_value,effect}))})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not save content rules.');
      setMessage('Saved '+data.count+' content rule(s).');
    }catch(err){setError(err.message);}
    finally{setSaving(false);}
  };

  return <div className="q-admin-content-manager">
    <button type="button" className="q-admin-content-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close content manager':'Manage content'}</button>
    {open&&<section className="q-admin-content-editor" aria-label={'Content access for '+username}>
      <div className="q-admin-content-heading"><div><h4>Content access · {username}</h4><p>Build an allow-list, then block specific genres or titles. Block rules always win.</p></div></div>
      <p className="q-admin-content-note"><strong>Important:</strong> No allow rules means no catalogue titles are visible. To let someone browse normally, add an Allow rule for Movies and/or TV, then add Block rules for anything they should not see.</p>
      {loading?<p className="q-admin-content-status">Loading saved rules…</p>:<>
        <div className="q-admin-rule-builder">
          <select aria-label="Rule category" value={type} onChange={e=>setType(e.target.value)}>
            <option value="genre">Genre</option><option value="media_type">Media type</option><option value="title">Specific title</option>
          </select>
          {type==='media_type'?<select aria-label="Media type" value={value} onChange={e=>setValue(e.target.value)}><option value="">Choose type</option><option value="movie">Movies</option><option value="tv">TV shows</option></select>:
            <input aria-label={type==='genre'?'Genre name':'Title ID'} value={value} onChange={e=>setValue(e.target.value)} placeholder={type==='genre'?'e.g. Horror':'e.g. movie:550 or tv:1399'}/>}
          <select aria-label="Rule action" value={effect} onChange={e=>setEffect(e.target.value)}><option value="allow">Allow</option><option value="deny">Block</option></select>
          <button type="button" onClick={addRule}>Add rule</button>
        </div>
        <div className="q-admin-rule-list">{rules.length?rules.map((rule,index)=><div className="q-admin-rule" key={rule.rule_type+'-'+rule.rule_value+'-'+rule.effect+'-'+index}>
          <span className={rule.effect==='deny'?'is-deny':'is-allow'}>{rule.effect==='deny'?'BLOCK':'ALLOW'}</span>
          <b>{rule.rule_type==='media_type'?(rule.rule_value==='movie'?'Movies':'TV shows'):rule.rule_type==='title'?'Title':'Genre'}</b>
          <code>{rule.rule_value}</code><button type="button" onClick={()=>setRules(current=>current.filter((_,i)=>i!==index))}>Remove</button>
        </div>):<p className="q-admin-content-empty">No rules saved. This account currently has no catalogue access.</p>}</div>
        <div className="q-admin-content-actions"><button type="button" onClick={()=>setRules([])}>Clear all</button><button type="button" className="q-admin-content-save" disabled={saving||loading} onClick={save}>{saving?'Saving…':'Save content access'}</button></div>
      </>}
      {error&&<p className="q-admin-content-error" role="alert">{error}</p>}
      {message&&<p className="q-admin-content-success" role="status">{message}</p>}
    </section>}
  </div>;
}
