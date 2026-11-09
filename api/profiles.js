import { requireActive, requireSameOrigin, send, supabase } from '../server/auth.js';

const validName = value => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 32;
const colors = new Set(['blue','purple','green','orange','pink','red']);
const safeProfile = row => ({ id: row.id, name: row.name, avatar: row.avatar, isKids: Boolean(row.is_kids), createdAt: row.created_at });

export default async function handler(req, res) {
  if (!requireSameOrigin(req, res)) return;
  if (!['GET','POST','PATCH','DELETE'].includes(req.method)) return send(res,405,{error:'Method not allowed.'},{Allow:'GET, POST, PATCH, DELETE'});
  const session = await requireActive(req,res);
  if (!session) return;
  const userId = session.user.id;
  try {
    if (req.method === 'GET') {
      let { data, error } = await supabase.from('qwerty_profiles').select('id,name,avatar,is_kids,created_at').eq('user_id',userId).order('created_at',{ascending:true});
      if (error) throw error;
      if (!data?.length) {
        const { data: created, error: createError } = await supabase.from('qwerty_profiles').insert({user_id:userId,name:session.profile.username,avatar:'blue'}).select('id,name,avatar,is_kids,created_at').single();
        if (createError) throw createError;
        data = [created];
      }
      return send(res,200,{profiles:data.map(safeProfile)});
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res,400,{error:'Invalid request.'});
    if (req.method === 'POST') {
      if (!validName(body.name)) return send(res,400,{error:'Profile name must be 1–32 characters.'});
      const { count, error: countError } = await supabase.from('qwerty_profiles').select('id',{count:'exact',head:true}).eq('user_id',userId);
      if (countError) throw countError;
      if ((count || 0) >= 5) return send(res,409,{error:'You can have up to 5 profiles per account.'});
      const { data, error } = await supabase.from('qwerty_profiles').insert({user_id:userId,name:body.name.trim(),avatar:colors.has(body.avatar)?body.avatar:'blue',is_kids:Boolean(body.isKids)}).select('id,name,avatar,is_kids,created_at').single();
      if (error) throw error;
      return send(res,201,{profile:safeProfile(data)});
    }
    if (typeof body.profileId !== 'string') return send(res,400,{error:'A profile is required.'});
    const lookup = supabase.from('qwerty_profiles').select('id,name,avatar,is_kids,created_at').eq('user_id',userId).eq('id',body.profileId);
    if (req.method === 'PATCH') {
      const patch = {};
      if (body.name !== undefined) { if (!validName(body.name)) return send(res,400,{error:'Profile name must be 1–32 characters.'}); patch.name=body.name.trim(); }
      if (body.avatar !== undefined) patch.avatar=colors.has(body.avatar)?body.avatar:'blue';
      if (body.isKids !== undefined) patch.is_kids=Boolean(body.isKids);
      if (!Object.keys(patch).length) return send(res,400,{error:'No profile changes supplied.'});
      patch.updated_at=new Date().toISOString();
      const {data,error}=await lookup.update(patch).select('id,name,avatar,is_kids,created_at').maybeSingle();
      if(error)throw error;
      return data?send(res,200,{profile:safeProfile(data)}):send(res,404,{error:'Profile not found.'});
    }
    const {data:all,error:allError}=await supabase.from('qwerty_profiles').select('id').eq('user_id',userId);
    if(allError)throw allError;
    if((all||[]).length<=1)return send(res,409,{error:'An account must keep at least one profile.'});
    const {error}=await lookup.delete();
    if(error)throw error;
    return send(res,200,{ok:true});
  } catch (error) {
    console.error('Profile API error',error);
    return send(res,503,{error:'Profiles are temporarily unavailable. Check that the profiles SQL migration has been applied.'});
  }
}
