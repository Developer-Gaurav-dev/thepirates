import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { consumeLoginAttempt } from '../server/login-limit.js';
import { requireActive, requireSameOrigin, send, supabase, createProfileAccessToken, requireProfileAccess } from '../server/auth.js';

const scrypt = promisify(scryptCallback);
const validName = value => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 32;
const validPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const colors = new Set(['blue','purple','green','orange','pink','red']);
const fields = 'id,name,avatar,is_kids,is_primary,password_hash,created_at';
const safeProfile = row => ({ id: row.id, name: row.name, avatar: row.avatar, isKids: Boolean(row.is_kids), isPrimary: Boolean(row.is_primary), hasPassword: Boolean(row.password_hash), createdAt: row.created_at });

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${Buffer.from(hash).toString('base64')}`;
}
async function verifyPassword(password, encoded) {
  const [scheme, saltText, hashText] = String(encoded || '').split('$');
  if (scheme !== 'scrypt' || !saltText || !hashText) return false;
  try {
    const salt = Buffer.from(saltText, 'base64');
    const expected = Buffer.from(hashText, 'base64');
    const actual = Buffer.from(await scrypt(password, salt, expected.length));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch { return false; }
}
async function requireMainProfile(userId, profileId) {
  if (typeof profileId !== 'string' || !profileId) return false;
  const { data, error } = await supabase.from('qwerty_profiles').select('id,is_primary')
    .eq('id', profileId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return Boolean(data?.is_primary);
}

export default async function handler(req, res) {
  if (!requireSameOrigin(req, res)) return;
  if (!['GET','POST','PATCH','DELETE'].includes(req.method)) return send(res,405,{error:'Method not allowed.'},{Allow:'GET, POST, PATCH, DELETE'});
  const session = await requireActive(req,res);
  if (!session) return;
  const userId = session.user.id;
  try {
    if (req.method === 'GET') {
      let { data, error } = await supabase.from('qwerty_profiles').select(fields).eq('user_id',userId).order('created_at',{ascending:true});
      if (error) throw error;
      if (!data?.length) {
        const { data: created, error: createError } = await supabase.from('qwerty_profiles')
          .insert({user_id:userId,name:session.profile.username,avatar:'blue',is_primary:true})
          .select(fields).single();
        if (createError?.code === '23505') {
          const { data: existing, error: reloadError } = await supabase.from('qwerty_profiles').select(fields).eq('user_id',userId).order('created_at',{ascending:true});
          if (reloadError || !existing?.length) throw reloadError || createError;
          data = existing;
        } else {
          if (createError) throw createError;
          data = [created];
        }
      } else if (!data.some(row => row.is_primary)) {
        const { error: primaryError } = await supabase.from('qwerty_profiles').update({is_primary:true})
          .eq('id',data[0].id).eq('user_id',userId);
        if (primaryError) throw primaryError;
        data[0].is_primary = true;
      }
      return send(res,200,{profiles:data.map(safeProfile)});
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res,400,{error:'Invalid request.'});

    if (req.method === 'POST' && body.action === 'set-main-password') {
      if (typeof body.profileId !== 'string' || !validPassword(body.password)) return send(res,400,{error:'Main Profile password must be 8–128 characters.'});
      const {data:main,error:mainError}=await supabase.from('qwerty_profiles').select('id,is_primary,password_hash').eq('id',body.profileId).eq('user_id',userId).maybeSingle();
      if(mainError)throw mainError;
      if(!main?.is_primary)return send(res,403,{error:'Only the Main Profile can have the owner password.'});
      if(main.password_hash)return send(res,409,{error:'The Main Profile password is already set. Unlock it to manage profiles.'});
      const password_hash=await hashPassword(body.password);
      const {data:updated,error}=await supabase.from('qwerty_profiles').update({password_hash,updated_at:new Date().toISOString()}).eq('id',body.profileId).eq('user_id',userId).eq('is_primary',true).is('password_hash',null).select('id').maybeSingle();
      if(error)throw error;
      if(!updated)return send(res,409,{error:'The Main Profile password was already set. Unlock it to continue.'});
      return send(res,200,{ok:true});
    }

    if (req.method === 'POST' && body.action === 'unlock') {
      if (typeof body.profileId !== 'string' || (body.password !== undefined && typeof body.password !== 'string')) return send(res,400,{error:'Enter the profile password.'});
      const {data,error}=await supabase.from('qwerty_profiles').select('id,password_hash')
        .eq('id',body.profileId).eq('user_id',userId).maybeSingle();
      if(error)throw error;
      if(!data)return send(res,404,{error:'Profile not found.'});
      if(!data.password_hash)return send(res,200,{ok:true,token:createProfileAccessToken(userId,data.id,data.password_hash || null)});
      const attempt=await consumeLoginAttempt(supabase,req,`profile:${data.id}`);
      if(!attempt.allowed)return send(res,429,{error:'Too many profile unlock attempts. Try again later.'},{'Retry-After':String(Math.max(1,Number(attempt.retry_after)||900))});
      if(!validPassword(body.password) || !await verifyPassword(body.password,data.password_hash))return send(res,401,{error:'That profile password is incorrect.'});
      return send(res,200,{ok:true,token:createProfileAccessToken(userId,data.id,data.password_hash)});
    }

    if (req.method === 'POST') {
      if (!await requireMainProfile(userId,body.actorProfileId)) return send(res,403,{error:'Only the Main Profile can add profiles.'});
      if (!await requireProfileAccess(req,res,userId,body.actorProfileId)) return;
      if (!validName(body.name)) return send(res,400,{error:'Profile name must be 1–32 characters.'});
      const { data: existingNames, error: namesError } = await supabase.from('qwerty_profiles').select('name').eq('user_id',userId);
      if (namesError) throw namesError;
      const normalizedName = body.name.trim().toLocaleLowerCase();
      if ((existingNames || []).some(profile => String(profile.name || '').trim().toLocaleLowerCase() === normalizedName))
        return send(res,409,{error:'That profile name already exists. Choose a different name.'});
      const { count, error: countError } = await supabase.from('qwerty_profiles').select('id',{count:'exact',head:true}).eq('user_id',userId);
      if (countError) throw countError;
      if ((count || 0) >= 5) return send(res,409,{error:'You can have up to 5 profiles per account.'});
      const { data, error } = await supabase.from('qwerty_profiles').insert({user_id:userId,name:body.name.trim(),avatar:colors.has(body.avatar)?body.avatar:'blue',is_kids:Boolean(body.isKids),is_primary:false}).select(fields).single();
      if (error?.code === '23514' && error.message?.includes('qwerty_profiles_account_limit')) return send(res,409,{error:'You can have up to 5 profiles per account.'});
      if (error?.code === '23505') return send(res,409,{error:'That profile name already exists. Choose a different name.'});
      if (error) throw error;
      return send(res,201,{profile:safeProfile(data)});
    }

    if (typeof body.profileId !== 'string') return send(res,400,{error:'A profile is required.'});
    if (!await requireMainProfile(userId,body.actorProfileId)) return send(res,403,{error:'Only the Main Profile can manage other profiles.'});
    if (!await requireProfileAccess(req,res,userId,body.actorProfileId)) return;
    const {data:target,error:targetError}=await supabase.from('qwerty_profiles').select(fields)
      .eq('user_id',userId).eq('id',body.profileId).maybeSingle();
    if(targetError)throw targetError;
    if(!target)return send(res,404,{error:'Profile not found.'});
    if(target.is_primary)return send(res,403,{error:'The Main Profile cannot be changed or deleted here.'});

    if (req.method === 'PATCH') {
      if (!validPassword(body.password)) return send(res,400,{error:'Password must be 8–128 characters.'});
      const password_hash=await hashPassword(body.password);
      const {data,error}=await supabase.from('qwerty_profiles').update({password_hash,updated_at:new Date().toISOString()})
        .eq('user_id',userId).eq('id',body.profileId).eq('is_primary',false).select(fields).maybeSingle();
      if(error)throw error;
      return data?send(res,200,{profile:safeProfile(data)}):send(res,404,{error:'Profile not found.'});
    }

    const {count,error:countError}=await supabase.from('qwerty_profiles').select('id',{count:'exact',head:true}).eq('user_id',userId);
    if(countError)throw countError;
    if((count||0)<=1)return send(res,409,{error:'An account must keep at least one profile.'});
    const {error}=await supabase.from('qwerty_profiles').delete().eq('user_id',userId).eq('id',body.profileId).eq('is_primary',false);
    if(error)throw error;
    return send(res,200,{ok:true});
  } catch (error) {
    console.error('Profile API error',error);
    return send(res,503,{error:'Profiles are temporarily unavailable. Check that the profiles SQL migration has been applied.'});
  }
}
