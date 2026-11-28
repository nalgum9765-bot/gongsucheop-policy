(function(root){
'use strict';
function validConfig(config){return Boolean(config&&/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey));}
function browserStorage(){try{if(!root.localStorage)return null;return {getItem:key=>root.sessionStorage?.getItem(key)??root.localStorage.getItem(key),setItem:(key,value)=>{const target=root.localStorage.getItem('work-login-remember')==='false'?root.sessionStorage:root.localStorage;target.setItem(key,value);},removeItem:key=>{root.localStorage.removeItem(key);root.sessionStorage?.removeItem(key);}};}catch{return null;}}
class WorkClient{
 constructor(config,request=fetch,storage=browserStorage()){if(!validConfig(config))throw Error('서버 연결 설정을 확인해주세요.');this.config=config;this.fetch=(...args)=>request(...args);this.storage=storage;this.storageKey='work-auth:'+config.url;this.session=null;}
 setRemember(remember){try{root.localStorage?.setItem('work-login-remember',String(remember));this.storage?.removeItem(this.storageKey);if(this.session)this.persist();}catch{throw Error('로그인 저장 설정을 확인해주세요.');}}
 persist(){try{if(this.session)this.storage?.setItem(this.storageKey,JSON.stringify(this.session));else this.storage?.removeItem(this.storageKey);}catch{}}
 async restore(){try{const stored=this.storage?.getItem(this.storageKey);if(!stored)return false;const session=JSON.parse(stored);if(!session?.refresh_token||!session.user?.id)throw Error('session');this.session=session;if(!session.expires_at||session.expires_at*1000<Date.now()+60000)await this.refresh();const user=await this.request('/auth/v1/user',undefined,'GET',true);if(!user?.id||user.id!==session.user.id)throw Error('session');this.session.user=user;this.persist();return true;}catch(error){if(error instanceof TypeError)throw error;this.session=null;this.persist();return false;}}
 async request(path,body,method='POST',auth=false){if(auth&&!this.session?.access_token)throw Error('다시 로그인해주세요.');const response=await this.fetch(this.config.url.replace(/\/$/,'')+path,{method,headers:{apikey:this.config.publishableKey,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+this.session.access_token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await response.json().catch(()=>null);if(!response.ok)throw Error(data?.msg||data?.message||data?.error_description||'연결하지 못했어요. 다시 시도해주세요.');return data;}
 async googleLoginUrl(redirectTo){return this.oauthLoginUrl("google",redirectTo);}
 async oauthLoginUrl(provider,redirectTo){
 if(!["google","kakao"].includes(provider))throw Error("로그인 방법을 확인해주세요.");
 const target=new URL(redirectTo);if(target.username||target.password||target.hash||!(target.protocol==='https:'||(target.protocol==='http:'&&['localhost','127.0.0.1'].includes(target.hostname))))throw Error('로그인 복귀 주소를 확인해주세요.');
 if(!this.storage)throw Error('로그인을 위해 기기 저장 공간을 허용해주세요.');
 const bytes=crypto.getRandomValues(new Uint8Array(32)),encode=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const verifier=encode(bytes),challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 this.storage.setItem(this.storageKey+':pkce',JSON.stringify({verifier,created:Date.now()}));
 const url=new URL(this.config.url+'/auth/v1/authorize');url.search=new URLSearchParams({provider,redirect_to:target.href,code_challenge:challenge,code_challenge_method:'s256',...(provider==='google'?{scopes:'openid email profile',prompt:'select_account'}:{})}).toString();return url.href;
 }
 async exchangeGoogleCode(code){
 const key=this.storageKey+':pkce',saved=JSON.parse(this.storage?.getItem(key)||'null');
 if(!saved?.verifier||Date.now()-saved.created>600000)throw Error('로그인 요청이 만료됐어요. 다시 시작해주세요.');
 try{const session=await this.request('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:saved.verifier});if(!session?.access_token||!session.refresh_token||!session.user?.id)throw Error('로그인 응답을 확인해주세요.');this.session=session;this.persist();return session;}finally{this.storage?.removeItem(key);}
 }
 async naverLoginUrl(){
 if(!this.storage)throw Error('로그인을 위해 기기 저장 공간을 허용해주세요.');
 const proof=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const result=await this.request('/functions/v1/naver-auth',{action:'start',proof});
 const target=new URL(result.url);if(target.origin!=='https://nid.naver.com'||target.pathname!=='/oauth2.0/authorize'||! /^[a-f0-9]{64}$/.test(result.state))throw Error('로그인 주소를 확인해주세요.');
 this.storage.setItem(this.storageKey+':naver',JSON.stringify({state:result.state,proof,created:Date.now()}));return target.href;
 }
 async exchangeNaverState(state){
 const key=this.storageKey+':naver',saved=JSON.parse(this.storage?.getItem(key)||'null');
 if(!saved||saved.state!==state||Date.now()-saved.created>600000)throw Error('로그인을 시작한 브라우저에서 다시 시도해주세요.');
 try{const session=await this.request('/functions/v1/naver-auth',{action:'exchange',state,proof:saved.proof});if(!session?.access_token||!session.refresh_token||!session.user?.id)throw Error('로그인 응답을 확인해주세요.');this.session=session;this.persist();return session;}finally{this.storage?.removeItem(key);}
 }
 async usernameLogin(identifier,password){const s=await this.request('/functions/v1/username-login',{identifier,password});if(!s?.access_token||!s.refresh_token||!s.user?.id)throw Error('로그인 응답을 확인해주세요.');this.session=s;this.persist();return s;}
 async passwordLogin(email,password){const s=await this.request('/auth/v1/token?grant_type=password',{email,password});if(!s?.access_token||!s.refresh_token||!s.user?.id)throw Error('로그인 응답을 확인해주세요.');this.session=s;this.persist();return s;}
 signUp(email,password,redirect,identifier){return this.request('/auth/v1/signup?redirect_to='+encodeURIComponent(redirect),{email,password,data:identifier?{login_id:identifier}:undefined});}
 sendFindIdLink(email,redirect){return this.request('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{email,create_user:false});}
 recover(email,redirect){return this.request('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect),{email});}
 async acceptEmailLink(hash){const p=new URLSearchParams(hash.replace(/^#/,''));if(p.get('error_description'))throw Error(p.get('error_description'));const access=p.get('access_token'),refresh=p.get('refresh_token');if(!access||!refresh)throw Error('인증 링크가 만료되었어요. 다시 요청해주세요.');const previous=this.session;this.session={access_token:access,refresh_token:refresh,expires_at:Math.floor(Date.now()/1000)+Number(p.get('expires_in')||3600)};try{const user=await this.request('/auth/v1/user',undefined,'GET',true);if(!user?.id)throw Error('인증 정보를 확인해주세요.');this.session.user=user;this.persist();return p.get('type');}catch(e){this.session=previous;throw e;}}
 async changePassword(password){if(this.session?.expires_at*1000<Date.now()+60000)await this.refresh();return this.request('/auth/v1/user',{password},'PUT',true);}
 sendCode(email){return this.request('/auth/v1/otp',{email,create_user:true});}
 async verifyCode(email,token){const s=await this.request('/auth/v1/verify',{email,token,type:'email'});if(!s?.access_token||!s.user?.id)throw Error('로그인 응답을 확인해주세요.');this.session=s;this.persist();return s;}
 async refresh(){if(!this.session?.refresh_token)throw Error('다시 로그인해주세요.');const s=await this.request('/auth/v1/token?grant_type=refresh_token',{refresh_token:this.session.refresh_token});if(!s?.access_token)throw Error('다시 로그인해주세요.');this.session=s;this.persist();return s;}
 async rpc(name,args){if(this.session&&this.session.expires_at*1000<Date.now()+60000)await this.refresh();return this.request('/rest/v1/rpc/'+name,args,'POST',true);}
 async list(table,query=''){if(!['work_teams','work_members','work_schedule','work_assignments','work_attendance','work_rates','work_wages','work_receipts','work_expenses','work_audit','work_sites'].includes(table))throw Error('지원하지 않는 목록이에요.');if(this.session&&this.session.expires_at*1000<Date.now()+60000)await this.refresh();return this.request('/rest/v1/'+table+'?select=*'+query,undefined,'GET',true);}
 async uploadPhoto(team,file){if(!this.session?.user?.id)throw Error('로그인이 필요해요.');if(file.size>5000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('5MB 이하 JPG·PNG·WebP 사진을 선택해주세요.');if(this.session.expires_at*1000<Date.now()+60000)await this.refresh();const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type],path=team+'/'+this.session.user.id+'/'+crypto.randomUUID()+'.'+extension,response=await this.fetch(this.config.url.replace(/\/$/,'')+'/storage/v1/object/work-receipts/'+path,{method:'POST',headers:{apikey:this.config.publishableKey,Authorization:'Bearer '+this.session.access_token,'Content-Type':file.type},body:file});if(!response.ok)throw Error('사진을 저장하지 못했어요. 다시 확인해주세요.');return path;}
 async photoUrl(path){const result=await this.request('/storage/v1/object/sign/work-receipts/'+path,{expiresIn:60},'POST',true);if(!result?.signedURL)throw Error('사진을 확인하지 못했어요.');return this.config.url.replace(/\/$/,'')+'/storage/v1'+result.signedURL;}
 async deleteAccount(confirmation){return this.request('/functions/v1/delete-account',{confirmation},'POST',true);}
 async logout(){try{if(this.session)await this.request('/auth/v1/logout',{},'POST',true);}finally{this.session=null;this.persist();}}
}
// 화면에 보여줄 오류 문구. 서버의 한글 안내는 그대로 두고, 개발자용·영문 오류만 바꾼다.
function friendlyError(error){
 const raw=String(error?.message??error??'').trim();
 if(!raw)return '';
 const rules=[
  [/Invalid login credentials/i,'아이디 또는 비밀번호를 확인해주세요.'],
  [/Failed to fetch|NetworkError|Load failed|network request|ERR_INTERNET|timed? ?out/i,'인터넷 연결을 확인한 뒤 다시 시도해주세요.'],
  [/JWT|token (is |has )?expired|refresh token|session (expired|not found|missing)/i,'로그인이 만료됐어요. 다시 로그인해주세요.'],
  [/rate limit|too many requests|only request this (once )?after/i,'요청이 많아요. 잠시 후 다시 시도해주세요.'],
  [/schema cache|Could not find the .*(function|table|column)|(function|relation|column) .*does not exist|SQL|Firebase|서버 통합/i,'지금은 사용할 수 없는 기능이에요. 계속되면 앱 관리자에게 알려주세요.'],
  [/permission denied|row-level security|not authorized/i,'이 작업을 할 권한이 없어요.']
 ];
 const found=rules.find(([pattern])=>pattern.test(raw));
 const text=found?found[1]:/[가-힣]/.test(raw)?raw:'처리하지 못했어요. 잠시 후 다시 시도해주세요.';
 if(text!==raw&&typeof console!=='undefined')console.warn('원본 오류:',raw);
 return text;
}
const api={WorkClient,validConfig,friendlyError};if(typeof module!=='undefined')module.exports=api;else root.WorkConnection=api;
})(typeof window==='undefined'?globalThis:window);
