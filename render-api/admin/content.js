import { requireAdmin, requireSameOrigin, send, supabase } from '../../server/auth.js';
const TYPES=new Set(['title','tmdbid','media_type','genre','language','country']);
export default async function handler(req,res){
  if(!['GET','PUT'].includes(req.method))return send(res,405,{error:'Method not allowed.'},{Allow:'GET, PUT'});
  if(req.method==='PUT'&&!requireSameOrigin(req,res))return;
  const admin=await requireAdmin(req,res);if(!admin)return;
  try{
    if(req.method==='GET'){
      const {data,error}=await supabase.from('qwerty_global_content_rules').select('*').order('id');
      if(error)return send(res,500,{error:'Could not load global rules.'});
      return send(res,200,{rules:data||[]});
    }
    const rules=req.body?.rules;
    if(!Array.isArray(rules)||rules.length>500)return send(res,400,{error:'Provide up to 500 global rules.'});
    const clean=rules.map(r=>{
      if(!r||!TYPES.has(r.rule_type)||typeof r.rule_value!=='string'||!r.rule_value.trim()||!['allow','deny'].includes(r.effect))throw new Error('Invalid global rule.');
      const v=r.rule_value.trim();
      if(v.length>120||(r.rule_type==='media_type'&&!['movie','tv'].includes(v))||
        (r.rule_type==='tmdbid'&&!/^[1-9]\d{0,11}$/.test(v))||
        (r.rule_type==='title'&&!/^(movie|tv):([1-9]\d{0,11}|tt\d{6,12})$/.test(v))||
        (r.rule_type==='language'&&!/^[a-z]{2,3}$/i.test(v))||(r.rule_type==='country'&&!/^[a-z]{2}$/i.test(v)))throw new Error('Invalid rule value.');
      return {rule_type:r.rule_type,rule_value:v,effect:r.effect,active:r.active!==false,created_by:admin.user.id};
    });
    const {error:delError}=await supabase.from('qwerty_global_content_rules').delete().neq('id',-1);
    if(delError)return send(res,503,{error:'Could not replace global rules.'});
    if(clean.length){const {error}=await supabase.from('qwerty_global_content_rules').insert(clean);if(error)return send(res,503,{error:'Could not save global rules.'});}
    await supabase.from('qwerty_audit_logs').insert({actor_id:admin.user.id,actor_username:admin.profile.username,action:'content.global_rules.updated',target:'global',details:{count:clean.length}});
    return send(res,200,{ok:true,count:clean.length});
  }catch(e){return send(res,400,{error:e.message||'Invalid rules.'});}
}