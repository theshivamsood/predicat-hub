import {state,$,esc,api} from './common.js';
export async function joinPage(app){
 const raw=location.hash.slice(1)||sessionStorage.getItem('hub.joinToken');
 // Keep bearer token out of HTTP requests / referrers, and out of the visible URL after arrival.
 if(raw){sessionStorage.setItem('hub.joinToken',raw);history.replaceState(null,'','/join')}
 const wrap=body=>{app.innerHTML='<div class="login-main" style="min-height:100vh"><div class="login-box"><div class="eyebrow">Predicat Hub</div>'+body+'</div></div>'};
 const finish=tenant=>{sessionStorage.removeItem('hub.joinToken');location.replace('/workspaces/'+tenant+'/overview')};
 try{
  if(!raw)throw Error('Open the invitation link provided by your workspace administrator.');
  let me=null;try{me=await api('/auth/me')}catch(e){if(e.status!==401)throw e}state.me=me;state.tenant=null;
  const info=await api('/auth/invitation/info',{method:'POST',body:{token:raw}});
  const signed=me?.user?.email.toLowerCase()===info.email.toLowerCase();
  const header='<h1>Join '+esc(info.workspace)+'</h1><p class="muted">Invitation for '+esc(info.email)+'. After joining, your administrator will assign your access.</p>';
  if(signed){
   wrap(header+'<button id="acceptInvite" class="primary">Accept invitation</button><div class="form-error" id="joinError" role="alert"></div>');
   $('#acceptInvite').onclick=async()=>{try{const r=await api('/auth/invitation/accept',{method:'POST',body:{token:raw}});finish(r.tenant)}catch(e){$('#joinError').textContent=e.message}};
  }else if(me){
   wrap(header+'<p>You are signed in as '+esc(me.user.email)+'. Sign out first.</p><button id="joinSignOut" class="secondary">Sign out</button>');
   $('#joinSignOut').onclick=async()=>{await api('/auth/logout',{method:'POST'});location.reload()};
  }else if(info.demo){
   wrap(header+'<form id="joinForm"><div class="field"><label for="joinPassword">'+(info.existing?'Your existing password':'Choose a password')+'</label><input id="joinPassword" type="password" autocomplete="'+(info.existing?'current-password':'new-password')+'" required '+(!info.existing?'minlength="12" maxlength="256"':'')+'></div>'+(!info.existing?'<p class="muted">Use 12–256 characters.</p>':'')+'<div class="form-error" id="joinError" role="alert"></div><button class="primary" type="submit">'+(info.existing?'Sign in and join':'Create account and join')+'</button></form>');
   $('#joinForm').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{
    if(info.existing){await api('/auth/login',{method:'POST',body:{email:info.email,password:$('#joinPassword').value}});state.me=await api('/auth/me');const r=await api('/auth/invitation/accept',{method:'POST',body:{token:raw}});finish(r.tenant)}
    else{const r=await api('/auth/invitation/register',{method:'POST',body:{token:raw,password:$('#joinPassword').value}});finish(r.tenant)}
   }catch(e){$('#joinError').textContent=e.message;e.submitter.disabled=false}};
  }else wrap(header+'<a class="button primary" href="/api/v1/auth/oidc/start">Sign in with your identity provider</a>');
 }catch(e){sessionStorage.removeItem('hub.joinToken');wrap('<h1>Invitation unavailable</h1><p>'+esc(e.message)+'</p><a class="button secondary" href="/login">Return to sign in</a>')}
}
