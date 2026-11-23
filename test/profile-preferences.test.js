import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProfilePreferences, DEFAULT_PROFILE_PREFERENCES } from '../src/lib/profile-preferences.js';

process.env.SUPABASE_URL='https://preferences-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='test-preferences-key-never-used-on-network';
const {createProfileAccessToken}=await import('../server/auth.js');
const {default:preferencesApi}=await import('../api/profile-preferences.js');
const account='00000000-0000-4000-8000-000000000001',otherAccount='00000000-0000-4000-8000-000000000002';
const profileId='00000000-0000-4000-8000-000000000011';
const defaults={...DEFAULT_PROFILE_PREFERENCES};
const chosen={...defaults,genres:['Comedy','Drama'],languages:['hi'],subtitleLanguage:'en',audioLanguage:'hi',onboarded:true};
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};}
function request(method='GET',preferences=chosen,token=createProfileAccessToken(account,profileId)){
  return{method,query:{profileId},body:{profileId,preferences,userId:otherAccount},headers:{cookie:'qwerty_at=access',host:'grandline.test',origin:'https://grandline.test','x-forwarded-proto':'https','x-profile-access':token}};
}
function mock(t,fn){
  t.mock.method(globalThis,'fetch',async(input,options={})=>{
    const url=new URL(input);assert.equal(url.hostname,'preferences-test.supabase.co');
    if(url.pathname==='/auth/v1/user')return Response.json({id:account,aud:'authenticated'});
    if(url.pathname.endsWith('/qwerty_members'))return Response.json({user_id:account,username:'captain',role:'viewer',active:true});
    return fn(url,options);
  });
}
function ownedProfile(url){assert.equal(url.pathname,'/rest/v1/qwerty_profiles');assert.equal(url.searchParams.get('user_id'),'eq.'+account);assert.equal(url.searchParams.get('id'),'eq.'+profileId);}

test('preference normalization preserves supported choices and rejects unbounded/untrusted fields',()=>{
  assert.deepEqual(cleanProfilePreferences({}),defaults);
  assert.deepEqual(cleanProfilePreferences({...chosen,genres:[' comedy ','COMEDY','Drama'],languages:['HI','hi'],subtitleLanguage:'EN'}),chosen);
  for(const bad of [null,[],{role:'admin'},{genres:['invented']},{genres:Array(9).fill('Drama')},{languages:['eng']},{languages:['en&adult=true']},{languages:Array(7).fill('en')},{subtitleLanguage:'english'},{audioLanguage:0},{onboarded:'true'},{autoplayNext:'yes'}])assert.throws(()=>cleanProfilePreferences(bad));
});

test('preferences load is protected by profile proof and uses only session ownership',async t=>{
  mock(t,url=>{ownedProfile(url);return Response.json(url.searchParams.get('select')==='preferences'?{preferences:chosen}:{id:profileId,password_hash:null});});
  const res=response();await preferencesApi(request(),res);
  assert.equal(res.code,200);assert.deepEqual(res.body,{preferences:chosen});
});

test('preference save updates only owned preferences and invalidates only that profile cache',async t=>{
  const mutations=[];
  mock(t,(url,options)=>{
    if(url.pathname.endsWith('/qwerty_recommendation_cache')){
      assert.equal(options.method,'DELETE');assert.equal(url.searchParams.get('user_id'),'eq.'+account);assert.equal(url.searchParams.get('profile_id'),'eq.'+profileId);mutations.push('cache');return new Response(null,{status:204});
    }
    ownedProfile(url);
    if(options.method==='PATCH'){
      const row=JSON.parse(options.body);assert.deepEqual(Object.keys(row).sort(),['preferences','updated_at']);assert.deepEqual(row.preferences,chosen);mutations.push('preferences');return Response.json({id:profileId});
    }
    return Response.json({id:profileId,password_hash:null});
  });
  const res=response();await preferencesApi(request('PUT'),res);
  assert.equal(res.code,200);assert.deepEqual(res.body.preferences,chosen);assert.deepEqual(mutations,['preferences','cache']);
});

test('foreign or expired proofs never read preferences or mutate data',async t=>{
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const expired=createProfileAccessToken(account,profileId);now+=12*60*60*1000;
  mock(t,(url,options)=>{ownedProfile(url);assert.equal(url.searchParams.get('select'),'id,password_hash');assert.equal(options.method,'GET');return Response.json({id:profileId,password_hash:null});});
  for(const token of [expired,createProfileAccessToken(otherAccount,profileId),'']){
    const res=response();await preferencesApi(request('PUT',chosen,token),res);assert.equal(res.code,423);
  }
});

test('malformed preference saves and cross-site mutations never reach database writes',async t=>{
  mock(t,(url,options)=>{ownedProfile(url);assert.equal(options.method,'GET');return Response.json({id:profileId,password_hash:null});});
  const invalid=response();await preferencesApi(request('PUT',{...chosen,onboarded:'true'}),invalid);assert.equal(invalid.code,400);
  const req=request('PUT');req.headers.origin='https://foreign.test';const foreign=response();await preferencesApi(req,foreign);assert.equal(foreign.code,403);
  const badProfile=request();badProfile.query.profileId='../../other-profile';const malformed=response();await preferencesApi(badProfile,malformed);assert.equal(malformed.code,400);
});

test('cache-refresh failure reports saved preferences without exposing service errors',async t=>{
  mock(t,(url,options)=>{
    if(url.pathname.endsWith('/qwerty_recommendation_cache'))return Response.json({message:'synthetic-private-cache-error'},{status:500});
    ownedProfile(url);return Response.json(options.method==='PATCH'?{id:profileId}:{id:profileId,password_hash:null});
  });
  const res=response();await preferencesApi(request('PUT'),res);assert.equal(res.code,503);assert.match(res.body.error,/preferences were saved/);assert.doesNotMatch(res.body.error,/synthetic-private-cache-error/);
});
