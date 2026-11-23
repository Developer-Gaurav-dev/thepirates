import { requireAdmin, requireSameOrigin, send, supabase } from '../../server/auth.js';
export default async function handler(req,res){
 if(!['GET','PUT'].includes(req.method))return send(res,405,{error:'Method not allowed.'},{Allow:'GET, PUT'});
 if(req.method==='PUT'&&!requireSameOrigin(req,res))return;
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method==='GET'){
  const {data,error}=await supabase.from('qwerty_collections').select('*').order('created_at',{ascending:false});
  if(error)return send(res,500,{error:'Could not load collections.'});return send(res,200,{collections:data||[]});
 }
 const items=req.body?.items;
 if(typeof req.body?.name!=='string'||!req.body.name.trim()||req.body.name.length>80||!Array.isArray(items)||items.length>500)
  return send(res,400,{error:'Provide a collection name and up to 500 items.'});
 if(items.some(x=>!x||!['movie','tv'].includes(x.mediaType)||!['string','number'].includes(typeof x.tmdbId)||!/^[1-9]\d{0,11}$/.test(String(x.tmdbId))))
  return send(res,400,{error:'Each collection item needs a movie or TV type and a valid numeric TMDb ID.'});
 const safe=items.map(x=>({tmdbId:String(x.tmdbId),mediaType:x.mediaType}));
 const row={name:req.body.name.trim(),description:String(req.body.description||'').slice(0,500),items:safe,active:req.body.active!==false,created_by:admin.user.id,updated_at:new Date().toISOString()};
 const id=req.body.id;
 const query=id?supabase.from('qwerty_collections').update(row).eq('id',id).select().single():supabase.from('qwerty_collections').insert(row).select().single();
 const {data,error}=await query;if(error)return send(res,503,{error:'Could not save collection.'});
 await supabase.from('qwerty_audit_logs').insert({actor_id:admin.user.id,actor_username:admin.profile.username,action:'content.collection.saved',target:data.name,details:{items:safe.length}});
 return send(res,200,{collection:data});
}
