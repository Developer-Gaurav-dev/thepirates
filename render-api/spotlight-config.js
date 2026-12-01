import { requireActive, requireAdmin, requireSameOrigin, send, supabase } from '../server/auth.js';

const cleanIds=value=>{
  if(!Array.isArray(value)||value.length>100)throw new Error('Provide up to 100 TMDb title IDs.');
  const ids=[...new Set(value.map(item=>String(item)))];
  if(ids.some(id=>! /^[1-9]\\d{0,11}$/.test(id)))throw new Error('Spotlight IDs must be numeric TMDb IDs.');
  return ids;
};

export default async function handler(req,res){
  if(!['GET','PUT'].includes(req.method))return send(res,405,{error:'Method not allowed.'},{Allow:'GET, PUT'});
  if(req.method==='PUT'&&!requireSameOrigin(req,res))return;
  const active=req.method==='GET'?await requireActive(req,res):await requireAdmin(req,res);
  if(!active)return;
  try{
    if(req.method==='GET'){
      const {data,error}=await supabase.from('qwerty_spotlight_config').select('enabled,pinned_ids,excluded_ids,starts_at,ends_at,mood').eq('id',1).maybeSingle();
      if(error)throw error;
      const now=Date.now();
      const inWindow=!data?.starts_at||new Date(data.starts_at).getTime()<=now;
      const notExpired=!data?.ends_at||new Date(data.ends_at).getTime()>now;
      return send(res,200,{config:data?{...data,enabled:Boolean(data.enabled&&inWindow&&notExpired)}:{enabled:true,pinned_ids:[],excluded_ids:[],starts_at:null,ends_at:null,mood:'all'}});
    }
    const body=req.body||{};
    const pinned_ids=cleanIds(body.pinned_ids||[]);
    const excluded_ids=cleanIds(body.excluded_ids||[]);
    const starts_at=body.starts_at?new Date(body.starts_at):null;
    const ends_at=body.ends_at?new Date(body.ends_at):null;
    if((starts_at&&!Number.isFinite(starts_at.getTime()))||(ends_at&&!Number.isFinite(ends_at.getTime()))||(starts_at&&ends_at&&ends_at<=starts_at))return send(res,400,{error:'Choose a valid Spotlight schedule.'});
    const mood=String(body.mood||'all');
    if(!['all','action','comedy','romance','thriller','scifi','anime','family','chill'].includes(mood))return send(res,400,{error:'Choose a valid Spotlight mood.'});
    const row={id:1,enabled:body.enabled!==false,pinned_ids,excluded_ids,starts_at:starts_at?.toISOString()||null,ends_at:ends_at?.toISOString()||null,mood,updated_at:new Date().toISOString(),updated_by:active.user.id};
    const {data,error}=await supabase.from('qwerty_spotlight_config').upsert(row,{onConflict:'id'}).select().single();
    if(error)throw error;
    await supabase.from('qwerty_audit_logs').insert({actor_id:active.user.id,actor_username:active.profile.username,action:'spotlight.config.updated',target:'global',details:{pinned:pinned_ids.length,excluded:excluded_ids.length,enabled:row.enabled}});
    return send(res,200,{ok:true,config:data});
  }catch(error){
    console.error('Spotlight config error',error);
    return send(res,503,{error:'Spotlight settings are unavailable. Apply the spotlight SQL migration, then retry.'});
  }
}
