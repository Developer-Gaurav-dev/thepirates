import { useCallback, useEffect, useState } from 'react';

export function useRecommendations({active,profileId,profileAccessToken}) {
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [excluded,setExcluded]=useState([]);

  const refresh=useCallback(()=>setRetry(value=>value+1),[]);

  useEffect(()=>{setExcluded([]);},[profileId]);

  useEffect(()=>{
    let cancelled=false;
    const run=async()=>{
      if(!active)return;
      setData(null);setLoading(true);setError('');
      try{
        const params=new URLSearchParams({profileId});
        const response=await fetch('/api/watch-history?action=recommendations&'+params.toString(),{
          credentials:'same-origin',cache:'no-store',
          headers:{'X-Profile-Access':profileAccessToken},
          signal:AbortSignal.timeout(30000)
        });
        const payload=await response.json();
        if(!response.ok)throw new Error(payload.error||'Recommendations could not be loaded.');
        if(!cancelled)setData({...payload,_profileId:profileId});
      }catch(cause){if(!cancelled)setError(cause.message||'Recommendations could not be loaded.');}
      finally{if(!cancelled)setLoading(false);}
    };
    run();
    return()=>{cancelled=true;};
  },[active,profileId,profileAccessToken,retry]);

  const feedback=useCallback(async(item,value)=>{
    if(!profileId||!profileAccessToken||!item?.tmdbId)return;
    const response=await fetch('/api/watch-history',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','X-Profile-Access':profileAccessToken},
      body:JSON.stringify({action:'recommendation-feedback',profileId,titleKey:(item.mediaType==='tv'?'tv':'movie')+':tmdb:'+item.tmdbId,value,title:item})
    });
    const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||'Your feedback could not be saved.');
    if(value==='dislike'||value==='not_interested'){
      const key=(item.mediaType==='tv'?'tv':'movie')+':tmdb:'+item.tmdbId;
      setExcluded(previous=>previous.includes(key)?previous:[...previous,key]);
      setData(previous=>previous?{...previous,sections:(previous.sections||[]).map(section=>({...section,items:section.items.filter(candidate=>candidate.tmdbId!==item.tmdbId||candidate.mediaType!==item.mediaType)})).filter(section=>section.items.length)}:previous);
    }else{
      setRetry(value=>value+1);
    }
  },[profileId,profileAccessToken]);

  const current=data?._profileId===profileId?data:null;
  return {sections:current?.sections||[],loading,error,coldStart:Boolean(current?.coldStart),refresh,feedback,excluded:[...new Set([...(current?.excludedKeys||[]),...excluded])]};
}
