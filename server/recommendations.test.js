import test from 'node:test';
import assert from 'node:assert/strict';
import { rankRecommendations, titleKey } from './recommendations.js';

const candidate=(id,mediaType,genres,rating=8,popularity=100)=>({
  id:String(id),tmdbId:String(id),mediaType,type:mediaType==='tv'?'TV Show':'Movie',
  name:'Title '+id,genres,language:'en',rating:String(rating),popularity,voteCount:500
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


test('recommendation shelves never repeat a title across sections',()=>{
  const candidates=Array.from({length:50},(_,index)=>candidate(index+200,index%2?'tv':'movie',['Drama','Mystery'],7.8,120+index));
  const result=rankRecommendations(candidates,[],[],'unique-profile');
  const keys=result.sections.flatMap(section=>section.items.map(item=>titleKey(item.mediaType,item.tmdbId)));
  assert.equal(keys.length,new Set(keys).size);
});

test('strict quality threshold removes low-rated titles when enough good candidates exist',()=>{
  const good=Array.from({length:16},(_,index)=>candidate(index+300,'movie',['Drama'],7.2,180));
  const bad=candidate(399,'tv',['Drama'],4.8,12);
  const result=rankRecommendations([...good,bad],[],[],'quality-profile');
  const keys=result.sections.flatMap(section=>section.items.map(item=>item.tmdbId));
  assert.ok(!keys.includes('399'));
});

test('recent releases receive a dedicated Fresh Finds shelf',()=>{
  const established=Array.from({length:14},(_,index)=>candidate(index+460,'movie',['Drama'],8.5,700));
  const recent={...candidate(450,'movie',['Adventure'],6.6,80),releaseDate:new Date().toISOString().slice(0,10)};
  const older={...candidate(451,'tv',['Drama'],8.2,500),releaseDate:'2012-01-01'};
  const result=rankRecommendations([...established,recent,older],[],[],'fresh-profile');
  const fresh=result.sections.find(section=>section.title==='Fresh Finds');
  assert.ok(fresh);
  assert.ok(fresh.items.some(item=>item.tmdbId==='450'));
  assert.ok(!fresh.items.some(item=>item.tmdbId==='451'));
});
