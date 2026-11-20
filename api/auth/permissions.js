import { requireActive, requireAdmin, requireSameOrigin, send, supabase, validUsername } from '../../server/auth.js';

const RULE_TYPES = new Set(['title','tmdbid','media_type','genre','language','country']);
const cleanRules = rules => {
  if (!Array.isArray(rules) || rules.length > 200) throw new Error('Provide up to 200 permission rules.');
  return rules.map(rule => {
    if (!rule || !RULE_TYPES.has(rule.rule_type) || typeof rule.rule_value !== 'string' ||
        !rule.rule_value.trim() || !['allow','deny'].includes(rule.effect)) throw new Error('Invalid permission rule.');
    const value = rule.rule_value.trim();
    if (value.length > 120) throw new Error('Permission value is too long.');
    if (rule.rule_type === 'media_type' && !['movie','tv'].includes(value)) throw new Error('Invalid media type.');
    if (rule.rule_type === 'tmdbid' && !/^[1-9]\\d{0,11}$/.test(value)) throw new Error('TMDb rules must use a numeric TMDb ID.');
    if (rule.rule_type === 'title' && !/^(movie|tv):([1-9]\\d{0,11}|tt\\d{6,12})$/.test(value)) throw new Error('Use movie:550 or tv:1399 for legacy title rules.');
    if (rule.rule_type === 'language' && !/^[a-z]{2,3}$/i.test(value)) throw new Error('Use a 2–3 letter language code.');
    if (rule.rule_type === 'country' && !/^[a-z]{2}$/i.test(value)) throw new Error('Use a 2-letter country code.');
    return { rule_type: rule.rule_type, rule_value: value, effect: rule.effect };
  });
};

function cleanSettings(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid content settings.');
  const maxRating = value.maxRating == null || value.maxRating === '' ? null : String(value.maxRating).toUpperCase();
  if (maxRating && !['G','PG','PG-13','R','NC-17','TV-Y','TV-Y7','TV-G','TV-PG','TV-14','TV-MA'].includes(maxRating))
    throw new Error('Choose a supported age-rating limit.');
  const expiresAt = value.expiresAt ? new Date(value.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) throw new Error('Invalid access expiry date.');
  const languages = Array.isArray(value.languages) ? value.languages : [];
  const countries = Array.isArray(value.countries) ? value.countries : [];
  if (languages.length > 40 || countries.length > 40 ||
      languages.some(x => typeof x !== 'string' || !/^[a-z]{2,3}$/i.test(x)) ||
      countries.some(x => typeof x !== 'string' || !/^[a-z]{2}$/i.test(x)))
    throw new Error('Invalid language or country restriction.');
  return { maxRating, languages: [...new Set(languages.map(x=>x.toLowerCase()))],
    countries: [...new Set(countries.map(x=>x.toLowerCase()))] };
}

async function loadGlobalRules() {
  const { data, error } = await supabase.from('qwerty_global_content_rules')
    .select('id,rule_type,rule_value,effect,active').eq('active', true).order('id');
  if (error) throw error;
  return data || [];
}

async function audit(actor, action, target, details = {}) {
  await supabase.from('qwerty_audit_logs').insert({
    actor_id: actor.user.id, actor_username: actor.profile.username,
    action, target, details
  });
}

export default async function handler(req, res) {
  if (!['GET','PUT'].includes(req.method)) return send(res,405,{error:'Method not allowed.'},{Allow:'GET, PUT'});
  if (req.method === 'PUT' && !requireSameOrigin(req,res)) return;
  try {
    if (req.method === 'GET' && !req.query?.username) {
      const session = await requireActive(req,res);
      if (!session) return;
      const { profile } = session;
      const globalRules = await loadGlobalRules();
      if (profile.role === 'admin') return send(res,200,{unrestricted:true,rules:[],settings:{},globalRules});
      const [{data,error},{data:member,error:memberError}] = await Promise.all([
        supabase.from('qwerty_member_permissions').select('rule_type,rule_value,effect').eq('user_id',session.user.id),
        supabase.from('qwerty_members').select('content_settings,content_expires_at').eq('user_id',session.user.id).maybeSingle()
      ]);
      if (error || memberError) return send(res,500,{error:'Could not load content permissions.'});
      return send(res,200,{unrestricted:false,rules:data||[],settings:member?.content_settings||{},
        expiresAt:member?.content_expires_at||null,globalRules});
    }

    const admin = await requireAdmin(req,res);
    if (!admin) return;
    const username = String(req.query?.username || req.body?.username || '').trim().toLowerCase();
    if (!validUsername(username)) return send(res,400,{error:'Provide a valid member Access ID.'});
    const {data:member,error:memberError}=await supabase.from('qwerty_members')
      .select('user_id,username,role,content_settings,content_expires_at').eq('username',username).maybeSingle();
    if(memberError||!member||member.role==='admin')return send(res,404,{error:'Viewer account not found.'});

    if(req.method==='GET'){
      const [{data,error},globalRules]=await Promise.all([
        supabase.from('qwerty_member_permissions').select('id,rule_type,rule_value,effect').eq('user_id',member.user_id).order('id'),
        loadGlobalRules()
      ]);
      if(error)return send(res,500,{error:'Could not load member permissions.'});
      return send(res,200,{username,rules:data||[],settings:member.content_settings||{},
        expiresAt:member.content_expires_at||null,globalRules});
    }

    const rules=cleanRules(req.body?.rules);
    const settings=cleanSettings(req.body?.settings||{});
    const expiresAt=req.body?.expiresAt ? new Date(req.body.expiresAt) : null;
    if(expiresAt && Number.isNaN(expiresAt.getTime()))return send(res,400,{error:'Invalid access expiry date.'});
    const {data:savedCount,error:replaceError}=await supabase.rpc('qwerty_replace_member_permissions',{
      actor_id:admin.user.id,member_id:member.user_id,new_rules:rules
    });
    if(replaceError)return send(res,503,{error:'Could not confirm saved permissions. Reload before retrying and verify the content-control SQL migration is applied.'});
    const {error:updateError}=await supabase.from('qwerty_members').update({
      content_settings:settings,content_expires_at:expiresAt?.toISOString()||null
    }).eq('user_id',member.user_id);
    if(updateError)return send(res,503,{error:'Rules saved, but member settings were not saved. Reload and retry settings.'});
    await audit(admin,'content.permissions.updated',username,{ruleCount:savedCount,settings,expiresAt:expiresAt?.toISOString()||null});
    return send(res,200,{ok:true,count:savedCount,settings,expiresAt:expiresAt?.toISOString()||null});
  }catch(error){
    const message=String(error?.message||'');
    if(message && message!=='')return send(res,400,{error:message});
    return send(res,503,{error:'Permissions service is temporarily unavailable. Apply the content-control SQL migration if this is a new installation.'});
  }
}
