import { requireActive, requireSameOrigin, send, supabase, requireProfileAccess } from '../server/auth.js';
import { makeTitleSnapshot, titleIdentity } from '../src/lib/identity.js';
import { ALGORITHM_VERSION, CACHE_TTL_MS, fetchCandidates, rankRecommendations } from '../server/recommendations.js';

const validKey = key => typeof key === 'string' && /^(movie|tv):(tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})$/.test(key);
const validRecommendationKey = key => typeof key === 'string' && /^(movie|tv):tmdb:[1-9]\d{0,11}$/.test(key);
export default async function handler(req,res) {
  if (!['GET','POST','DELETE'].includes(req.method)) return send(res,405,{error:'Method not allowed.'},{Allow:'GET, POST, DELETE'});
  if (req.method !== 'GET' && !requireSameOrigin(req,res)) return;
  const session=await requireActive(req,res); if(!session)return;
  const userId=session.user.id;
  try {
    if(req.method==='GET' && req.query?.action==='recommendations'){
      const profileId=String(req.query?.profileId||'');
      const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id')
        .eq('id',profileId).eq('user_id',userId).maybeSingle();
      if(profileError)throw profileError;
      if(!profile)return send(res,404,{error:'Profile not found.'});
      if(!await requireProfileAccess(req,res,userId,profileId))return;
      const {data:cached,error:cacheError}=await supabase.from('qwerty_recommendation_cache')
        .select('recommendations,computed_at').eq('user_id',userId).eq('profile_id',profileId).maybeSingle();
      if(cacheError)throw cacheError;
      const fresh=cached?.computed_at && cached?.recommendations?.algorithmVersion===ALGORITHM_VERSION && Array.isArray(cached?.recommendations?.excludedKeys) && Date.now()-new Date(cached.computed_at).getTime()<CACHE_TTL_MS;
      if(fresh && cached.recommendations && typeof cached.recommendations==='object' && !Array.isArray(cached.recommendations))
        return send(res,200,{...cached.recommendations,cached:true});
      const [{data:history,error:historyError},{data:feedback,error:feedbackError}]=await Promise.all([
        supabase.from('qwerty_watch_history').select('title_key,title,media_type,completed,last_watched_at')
          .eq('user_id',userId).eq('profile_id',profileId).order('last_watched_at',{ascending:false}).limit(100),
        supabase.from('qwerty_recommendation_feedback').select('title_key,title,action,updated_at')
          .eq('user_id',userId).eq('profile_id',profileId).limit(300)
      ]);
      if(historyError)throw historyError;
      if(feedbackError)throw feedbackError;
      const token=process.env.TMDB_BEARER_TOKEN;
      if(!token)return send(res,503,{error:'Recommendations are temporarily unavailable. TMDb is not configured.'});
      const candidates=await fetchCandidates(token,history||[]);
      const result={...rankRecommendations(candidates,history||[],feedback||[],profileId),excludedKeys:(feedback||[]).filter(row=>row.action==='dislike'||row.action==='not_interested').map(row=>row.title_key)};
      const {error:saveError}=await supabase.from('qwerty_recommendation_cache').upsert({
        user_id:userId,profile_id:profileId,recommendations:result,computed_at:new Date().toISOString()
      },{onConflict:'profile_id'});
      if(saveError)console.warn('Recommendation cache write failed',saveError.message);
      return send(res,200,{...result,cached:false});
    }
    if(req.method==='GET'){
      const profileId=String(req.query?.profileId||'');
      const {data,error}=await supabase.from('qwerty_profiles').select('id').eq('id',profileId).eq('user_id',userId).maybeSingle();
      if(error)throw error; if(!data)return send(res,404,{error:'Profile not found.'});
      if (!await requireProfileAccess(req,res,userId,profileId)) return;
      const {data:rows,error:historyError}=await supabase.from('qwerty_watch_history').select('id,title_key,title,media_type,season,episode,progress_seconds,duration_seconds,completed,last_watched_at').eq('user_id',userId).eq('profile_id',profileId).order('last_watched_at',{ascending:false}).limit(100);
      if(historyError)throw historyError;
      return send(res,200,{entries:rows||[]});
    }
    const body=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    if(!body||typeof body!=='object'||Array.isArray(body))return send(res,400,{error:'Invalid request.'});
    if(req.method==='POST' && body.action==='recommendation-feedback'){
      if(!validRecommendationKey(body.titleKey)||!['like','dislike','not_interested'].includes(body.value)
        || !body.title || typeof body.title!=='object' || !['movie','tv'].includes(body.title.mediaType)
        || typeof body.title.name!=='string' || body.title.name.length>180
        || String(body.title.mediaType)+':tmdb:'+String(body.title.tmdbId||'')!==body.titleKey)
        return send(res,400,{error:'Invalid recommendation feedback.'});
      if(typeof body.profileId!=='string')return send(res,400,{error:'A profile is required.'});
      const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id')
        .eq('id',body.profileId).eq('user_id',userId).maybeSingle();
      if(profileError)throw profileError;
      if(!profile)return send(res,404,{error:'Profile not found.'});
      if(!await requireProfileAccess(req,res,userId,body.profileId))return;
      const title={
        name:body.title.name.slice(0,180),
        mediaType:body.title.mediaType,
        genres:Array.isArray(body.title.genres)?body.title.genres.filter(value=>typeof value==='string').slice(0,12).map(value=>value.slice(0,48)):[],
        language:typeof body.title.language==='string'?body.title.language.slice(0,8):'',
        overview:typeof body.title.overview==='string'?body.title.overview.slice(0,1200):'',
        tagline:typeof body.title.tagline==='string'?body.title.tagline.slice(0,240):''
      };
      const {error}=await supabase.from('qwerty_recommendation_feedback').upsert({
        user_id:userId,profile_id:body.profileId,title_key:body.titleKey,title,action:body.value,updated_at:new Date().toISOString()
      },{onConflict:'profile_id,title_key'});
      if(error)throw error;
      await supabase.from('qwerty_recommendation_cache').delete().eq('user_id',userId).eq('profile_id',body.profileId);
      return send(res,200,{ok:true});
    }
    if(req.method==='DELETE'){
      if(typeof body.profileId!=='string')return send(res,400,{error:'A profile is required.'});
      const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id').eq('id',body.profileId).eq('user_id',userId).maybeSingle();
      if(profileError)throw profileError;if(!profile)return send(res,404,{error:'Profile not found.'});
      if (!await requireProfileAccess(req,res,userId,body.profileId)) return;
      const {error}=await supabase.from('qwerty_watch_history').delete().eq('user_id',userId).eq('profile_id',body.profileId);
      if(error)throw error;
      await supabase.from('qwerty_recommendation_cache').delete().eq('user_id',userId).eq('profile_id',body.profileId);
      return send(res,200,{ok:true});
    }
    if(!validKey(body.key)||typeof body.profileId!=='string'||!body.title||typeof body.title!=='object')return send(res,400,{error:'Invalid viewing record.'});
    const title=makeTitleSnapshot(body.title);
    if(titleIdentity(body.title)!==body.key)return send(res,400,{error:'Title identity does not match.'});
    const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id').eq('id',body.profileId).eq('user_id',userId).maybeSingle();
    if(profileError)throw profileError; if(!profile)return send(res,404,{error:'Profile not found.'});
    if (!await requireProfileAccess(req,res,userId,body.profileId)) return;
    const mediaType=body.title.mediaType;
    if(!['movie','tv'].includes(mediaType))return send(res,400,{error:'Invalid media type.'});
    const record={user_id:userId,profile_id:body.profileId,title_key:body.key,title,media_type:mediaType,season:mediaType==='tv'?Math.max(1,Number(body.season)||1):null,episode:mediaType==='tv'?Math.max(1,Number(body.episode)||1):null,progress_seconds:Math.max(0,Math.min(86400,Number(body.progressSeconds)||0)),duration_seconds:body.durationSeconds?Math.max(1,Math.min(86400,Number(body.durationSeconds))):null,completed:Boolean(body.completed),last_watched_at:new Date().toISOString()};
    const {error}=await supabase.from('qwerty_watch_history').insert(record);
    if(error)throw error;
    await supabase.from('qwerty_recommendation_cache').delete().eq('user_id',userId).eq('profile_id',body.profileId);
    return send(res,201,{ok:true});
  }catch(error){console.error('Watch history API error',error);return send(res,503,{error:'Watch history is temporarily unavailable. Check that the profiles SQL migration has been applied.'});}
}
