import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchCandidates, rankRecommendations, titleKey } from './recommendations.js';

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

test('chosen genres personalize a new profile without claiming it watched titles',()=>{
  const result=rankRecommendations([candidate(201,'movie',['Drama'],10,1000),candidate(202,'tv',['Science Fiction'],7,50)],[],[],'new-profile',{genres:['Science Fiction']});
  assert.equal(result.sections[0].items[0].tmdbId,'202');
  assert.equal(result.algorithmVersion,3);
  assert.equal(result.coldStart,false);
  assert.ok(result.sections.some(section=>section.title==='Your Chosen Genres'));
  assert.equal(result.sections.some(section=>section.title==='Because You Watched'),false);
});

test('language-only preferences rank matching titles without cold-start rotation',()=>{
  const english=candidate(203,'movie',['Drama'],9.9,1000),hindi={...candidate(204,'movie',['Drama'],7,60),language:'hi'};
  const result=rankRecommendations([english,hindi],[],[],'new-profile',{languages:['hi']});
  assert.equal(result.sections[0].items[0].tmdbId,'204');
  assert.equal(result.sections[0].items[0].recommendationReason,'In a language you enjoy');
  assert.equal(result.coldStart,false);
});

test('completed viewing gives more taste weight than a merely opened title',()=>{
  const history=[
    {title_key:'movie:tmdb:205',media_type:'movie',completed:false,title:{genres:['Action']},last_watched_at:new Date().toISOString()},
    {title_key:'movie:tmdb:206',media_type:'movie',completed:true,title:{genres:['Drama']},last_watched_at:new Date().toISOString()}
  ];
  const result=rankRecommendations([candidate(207,'movie',['Action']),candidate(208,'tv',['Drama'])],history,[]);
  assert.equal(result.sections[0].items[0].tmdbId,'208');
});

test('candidate feeds use chosen genres/languages, preserve media identities, and tolerate failed sources',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async(input,options)=>{
    const url=new URL(input);requests.push(url);
    assert.equal(url.origin,'https://api.themoviedb.org');
    assert.equal(options.headers.Authorization,'Bearer synthetic-token');
    if(url.pathname==='/3/movie/popular')return Response.json({}, {status:502});
    const mediaType=url.pathname.includes('/tv')?'tv':'movie';
    const id=url.searchParams.has('with_original_language')?302:301;
    const raw={id,genre_ids:[35],original_language:url.searchParams.get('with_original_language')||'en',vote_average:8,poster_path:'/fixture.jpg'};
    raw[mediaType==='tv'?'name':'title']='Preferred '+mediaType;
    if(url.pathname==='/3/trending/all/week')return Response.json({results:[{...raw,id:999,media_type:'movie',adult:true}]});
    return Response.json({results:[raw]});
  });
  const results=await fetchCandidates('synthetic-token',[],{genres:['Comedy'],languages:['hi']});
  assert.ok(requests.some(url=>url.searchParams.get('with_genres')==='35'));
  assert.ok(requests.some(url=>url.searchParams.get('with_original_language')==='hi'));
  assert.equal(requests.length,7);
  assert.ok(results.some(title=>title.mediaType==='tv'&&title.tmdbId==='302'&&title.language==='hi'));
  assert.ok(results.some(title=>title.mediaType==='movie'&&title.tmdbId==='302'));
  assert.equal(results.some(title=>title.tmdbId==='999'),false);
});
