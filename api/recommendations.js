import { requireActive, requireSameOrigin, send, supabase, requireProfileAccess } from '../server/auth.js';
import { CACHE_TTL_MS, fetchCandidates, rankRecommendations } from '../server/recommendations.js';

const validTitleKey = value => typeof value === 'string' && /^(movie|tv):tmdb:[1-9]\d{0,11}$/.test(value);
export default async function handler(req,res) {
  if (!['GET','POST'].includes(req.method)) return send(res,405,{error:'Method not allowed.'},{Allow:'GET, POST'});
  if (req.method==='POST' && !requireSameOrigin(req,res)) return;
  const session=await requireActive(req,res); if(!session)return;
  const userId=session.user.id;
  try {
    const body=req.method==='POST' ? (typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{})) : {};
    const profileId=String(req.method==='GET'?req.query?.profileId||'':body.profileId||'');
    if(!profileId)return send(res,400,{error:'A profile is required.'});
    const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id')
      .eq('id',profileId).eq('user_id',userId).maybeSingle();
    if(profileError)throw profileError;
    if(!profile)return send(res,404,{error:'Profile not found.'});
    if(!await requireProfileAccess(req,res,userId,profileId))return;

    if(req.method==='POST'){
      if(body.action!=='feedback'||!validTitleKey(body.titleKey)||!['like','dislike','not_interested'].includes(body.value)
        || !body.title || typeof body.title!=='object' || !['movie','tv'].includes(body.title.mediaType)
        || typeof body.title.name!=='string' || body.title.name.length>180)
        return send(res,400,{error:'Invalid recommendation feedback.'});
      const title={
        name:body.title.name.slice(0,180),
        mediaType:body.title.mediaType,
        genres:Array.isArray(body.title.genres)?body.title.genres.filter(value=>typeof value==='string').slice(0,12).map(value=>value.slice(0,48)):[],
        language:typeof body.title.language==='string'?body.title.language.slice(0,8):''
      };
      const record={user_id:userId,profile_id:profileId,title_key:body.titleKey,title,action:body.value,updated_at:new Date().toISOString()};
      const {error}=await supabase.from('qwerty_recommendation_feedback').upsert(record,{onConflict:'profile_id,title_key'});
      if(error)throw error;
      await supabase.from('qwerty_recommendation_cache').delete().eq('user_id',userId).eq('profile_id',profileId);
      return send(res,200,{ok:true});
    }

    const {data:cached,error:cacheError}=await supabase.from('qwerty_recommendation_cache')
      .select('recommendations,computed_at').eq('user_id',userId).eq('profile_id',profileId).maybeSingle();
    if(cacheError)throw cacheError;
    const fresh=cached?.computed_at && Date.now()-new Date(cached.computed_at).getTime()<CACHE_TTL_MS;
    if(fresh && cached.recommendations && typeof cached.recommendations==='object' && !Array.isArray(cached.recommendations))return send(res,200,{...cached.recommendations,cached:true});

    const [{data:history,error:historyError},{data:feedback,error:feedbackError}]=await Promise.all([
      supabase.from('qwerty_watch_history').select('title_key,title,media_type,completed,last_watched_at').eq('user_id',userId).eq('profile_id',profileId).order('last_watched_at',{ascending:false}).limit(100),
      supabase.from('qwerty_recommendation_feedback').select('title_key,title,action,updated_at').eq('user_id',userId).eq('profile_id',profileId).limit(300)
    ]);
    if(historyError)throw historyError;
    if(feedbackError)throw feedbackError;
    const token=process.env.TMDB_BEARER_TOKEN;
    if(!token)return send(res,503,{error:'Recommendations are temporarily unavailable. TMDb is not configured.'});
    const candidates=await fetchCandidates(token,history||[]);
    const result=rankRecommendations(candidates,history||[],feedback||[]);
    const payload={...result,cached:false};
    const {error:saveError}=await supabase.from('qwerty_recommendation_cache').upsert({
      user_id:userId,profile_id:profileId,recommendations:result,computed_at:new Date().toISOString()
    },{onConflict:'profile_id'});
    if(saveError)console.warn('Recommendation cache write failed',saveError.message);
    return send(res,200,payload);
  } catch(error) {
    console.error('Recommendations API error',error);
    return send(res,503,{error:'Recommendations are temporarily unavailable. Try again shortly.'});
  }
}
