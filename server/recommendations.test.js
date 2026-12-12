import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaste, rankRecommendations, titleKey, ALGORITHM_VERSION } from './recommendations.js';

const candidate=(id,mediaType,genres,rating=8,popularity=100,extra={})=>({
  id:String(id),tmdbId:String(id),mediaType,type:mediaType==='tv'?'TV Show':'Movie',
  name:'Title '+id,genres,language:'en',rating:String(rating),popularity,voteCount:500,...extra
});

test('personal taste ranks matching genres above unrelated titles',()=>{
  const history=[{
    title_key:'movie:tmdb:10',media_type:'movie',completed:true,
    last_watched_at:new Date().toISOString(),
    title:{tmdbId:'10',mediaType:'movie',genres:['Science Fiction'],language:'en'}
  }];
  const result=rankRecommendations([
    candidate(20,'movie',['Romance'],9,900),
    candidate(21,'tv',['Science Fiction','Drama'],7.5,80)
  ],history,[]);
  assert.equal(result.sections[0].items[0].tmdbId,'21');
  assert.equal(result.coldStart,false);
});

test('watched, liked and not-interested titles are not recommended again',()=>{
  const history=[{
    title_key:'movie:tmdb:10',media_type:'movie',last_watched_at:new Date().toISOString(),
    title:{tmdbId:'10',mediaType:'movie',genres:['Drama']}
  }];
  const feedback=[
    {title_key:'movie:tmdb:11',action:'like',title:{genres:['Drama'],language:'en'}},
    {title_key:'tv:tmdb:12',action:'not_interested',title:{genres:['Drama'],language:'en'}}
  ];
  const result=rankRecommendations([
    candidate(10,'movie',['Drama']),
    candidate(11,'movie',['Drama']),
    candidate(12,'tv',['Drama']),
    candidate(13,'movie',['Drama'])
  ],history,feedback);
  const ids=result.sections.flatMap(section=>section.items).map(item=>titleKey(item.mediaType,item.tmdbId));
  assert.ok(!ids.includes('movie:tmdb:10'));
  assert.ok(!ids.includes('movie:tmdb:11'));
  assert.ok(!ids.includes('tv:tmdb:12'));
  assert.ok(ids.includes('movie:tmdb:13'));
});

test('new profiles receive cold-start recommendations across movies and TV',()=>{
  const result=rankRecommendations([
    candidate(31,'movie',['Adventure'],8.5,300),
    candidate(32,'tv',['Drama'],8.2,200)
  ],[],[]);
  assert.equal(result.coldStart,true);
  assert.ok(result.sections.some(section=>section.items.some(item=>item.mediaType==='movie')));
  assert.ok(result.sections.some(section=>section.items.some(item=>item.mediaType==='tv')));
});

test('recommendation shelves remain diverse by primary genre',()=>{
  const candidates=Array.from({length:10},(_,index)=>candidate(index+50,'movie',['Action'],8.5,300-index));
  const result=rankRecommendations(candidates,[],[]);
  assert.ok(result.sections[0].items.length<=4);
});

test('cold-start recommendation ordering is profile-specific',()=>{
  const candidates=Array.from({length:20},(_,index)=>candidate(index+100,'movie',['Adventure'],8.5,300-index));
  const first=rankRecommendations(candidates,[],[],'profile-one').sections[0].items.map(item=>item.tmdbId);
  const second=rankRecommendations(candidates,[],[],'profile-two').sections[0].items.map(item=>item.tmdbId);
  assert.notDeepEqual(first,second);
});

test('a comedy-watching profile strongly prefers comedy over unrelated genres',()=>{
  const history=[{title_key:'movie:tmdb:90',media_type:'movie',completed:true,last_watched_at:new Date().toISOString(),title:{tmdbId:'90',mediaType:'movie',genres:['Comedy'],language:'en'}}];
  const result=rankRecommendations([candidate(91,'movie',['Drama'],10,1000),candidate(92,'movie',['Comedy'],7,50)],history,[],'comedy-profile');
  assert.equal(result.sections[0].items[0].tmdbId,'92');
});

test('story-description similarity can beat popularity when genres differ',()=>{
  const history=[{
    title_key:'tv:tmdb:201',media_type:'tv',completed:true,last_watched_at:new Date().toISOString(),
    title:{tmdbId:'201',mediaType:'tv',name:'Tokyo Revengers',genres:['Action & Adventure'],language:'ja',
      overview:'A young man travels through time to protect his friends and change the fate of a violent delinquent gang. Brotherhood loyalty rivalries and redemption shape his journey.'}
  }];
  const result=rankRecommendations([
    candidate(202,'movie',['Romance'],9.8,9500,{overview:'A romantic comedy about two strangers meeting during a summer holiday.'}),
    candidate(203,'tv',['Drama'],7.2,80,{overview:'A group of young delinquents form a loyal brotherhood, face rival gangs, protect their friends and struggle with redemption.'})
  ],history,[],'tokyo-profile');
  assert.equal(result.sections[0].items[0].tmdbId,'203');
  assert.match(result.sections[0].items[0].recommendationReason,/themes|Similar to|Because you enjoy/i);
});

test('repeated episode rows do not overweight one series in the taste profile',()=>{
  const history=[
    {title_key:'tv:tmdb:301',media_type:'tv',last_watched_at:'2026-12-12T10:00:00Z',title:{tmdbId:'301',mediaType:'tv',genres:['Drama'],language:'en'}},
    {title_key:'tv:tmdb:301',media_type:'tv',last_watched_at:'2026-12-12T11:00:00Z',title:{tmdbId:'301',mediaType:'tv',genres:['Drama'],language:'en'}},
    {title_key:'movie:tmdb:302',media_type:'movie',last_watched_at:'2026-12-12T09:00:00Z',title:{tmdbId:'302',mediaType:'movie',genres:['Comedy'],language:'en'}}
  ];
  const taste=buildTaste(history,[]);
  assert.equal(taste.historyCount,2);
  assert.ok(taste.genre.get('comedy')>0);
  assert.ok(taste.genre.get('drama')>0);
});

test('recommendation payload advertises the upgraded algorithm version',()=>{
  const result=rankRecommendations([candidate(401,'movie',['Adventure'])],[],[]);
  assert.equal(result.algorithmVersion,ALGORITHM_VERSION);
  assert.equal(result.algorithmVersion,3);
});

test('TMDb title-graph matches are labelled with the watched title',()=>{
  const history=[{
    title_key:'tv:tmdb:501',media_type:'tv',last_watched_at:new Date().toISOString(),
    title:{tmdbId:'501',mediaType:'tv',name:'Tokyo Revengers',genres:['Action & Adventure'],language:'ja'}
  }];
  const result=rankRecommendations([
    candidate(502,'tv',['Action & Adventure'],8,200,{_sourceWeight:.95,_sourceNames:['Tokyo Revengers']})
  ],history,[],'graph-profile');
  const becauseYouWatched=result.sections.find(section=>section.title==='Because You Watched');
  assert.equal(becauseYouWatched.items[0].tmdbId,'502');
  assert.equal(becauseYouWatched.items[0].recommendationReason,'Because you watched Tokyo Revengers');
});
