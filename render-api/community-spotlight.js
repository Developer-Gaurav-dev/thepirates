import { requireActive, send, supabase } from '../server/auth.js';

export default async function handler(req,res){
  if(req.method!=='GET')return send(res,405,{error:'Method not allowed.'},{Allow:'GET'});
  const active=await requireActive(req,res);if(!active)return;
  try{
    const since=new Date(Date.now()-30*86400000).toISOString();
    const {data,error}=await supabase.from('qwerty_watch_history')
      .select('user_id,title_key,title,media_type,last_watched_at')
      .gte('last_watched_at',since).order('last_watched_at',{ascending:false}).limit(2500);
    if(error)throw error;
    const groups=new Map();
    for(const row of data||[]){
      if(!row.title_key||!row.title||typeof row.title!=='object')continue;
      const entry=groups.get(row.title_key)||{title:row.title,users:new Set(),plays:0,lastWatched:row.last_watched_at};
      entry.users.add(row.user_id);entry.plays+=1;
      if(String(row.last_watched_at)>String(entry.lastWatched))entry.lastWatched=row.last_watched_at;
      groups.set(row.title_key,entry);
    }
    const items=[...groups.entries()].filter(([,entry])=>entry.users.size>=2)
      .sort((a,b)=>b[1].users.size-a[1].users.size||b[1].plays-a[1].plays)
      .slice(0,12).map(([key,entry])=>({...entry.title,communityUsers:entry.users.size,communityPlays:entry.plays,communityKey:key}));
    return send(res,200,{items,windowDays:30});
  }catch(error){
    console.error('Community Spotlight error',error);
    return send(res,503,{error:'Community Spotlight is temporarily unavailable.'});
  }
}
