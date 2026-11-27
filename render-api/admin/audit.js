import { requireAdmin, send, supabase } from '../../server/auth.js';
export default async function handler(req,res){
 if(req.method!=='GET')return send(res,405,{error:'Method not allowed.'},{Allow:'GET'});
 const admin=await requireAdmin(req,res);if(!admin)return;
 const limit=Math.min(200,Math.max(1,Number(req.query?.limit)||100));
 const {data,error}=await supabase.from('qwerty_audit_logs').select('id,actor_username,action,target,details,created_at').order('created_at',{ascending:false}).limit(limit);
 if(error)return send(res,500,{error:'Could not load audit history.'});
 return send(res,200,{events:data||[]});
}