import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
const base='http://127.0.0.1:3111/sare-bhare/';
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','3111','--strictPort'],{stdio:'ignore',env:{...process.env,VITE_SUPABASE_URL:'https://auth.example.test',VITE_SUPABASE_PUBLISHABLE_KEY:'test-publishable-key',VITE_API_URL:'',VITE_PLATFORM:'standalone'}});
let browser;
try {
 let ready=false;for(let i=0;i<100;i++){if(vite.exitCode!==null)throw new Error('Email test server failed to start');try{if((await fetch(base)).ok){ready=true;break}}catch{/* Starting. */}await delay(100)}assert.ok(ready);
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844}}),errors=[];let otpRequest,exchangeCount=0;
 const id='11111111-1111-4111-8111-111111111111',now=Math.floor(Date.now()/1000);
 const token=[{alg:'HS256',typ:'JWT'},{sub:id,aud:'authenticated',role:'authenticated',iat:now,exp:now+3600}].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.')+'.c2lnbmF0dXJl';
 const user={id,aud:'authenticated',role:'authenticated',email:'tester@example.test',email_confirmed_at:new Date().toISOString(),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),app_metadata:{provider:'email',providers:['email']},user_metadata:{},identities:[]};
 await context.route('https://auth.example.test/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/otp')){otpRequest={url,body:route.request().postDataJSON()};return route.fulfill({json:{}})}
  if(url.pathname.endsWith('/token')){assert.equal(url.searchParams.get('grant_type'),'pkce');const body=route.request().postDataJSON();assert.equal(body.auth_code,'test-callback');assert.ok(body.code_verifier?.length>20);return route.fulfill({json:{access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'test-refresh',user}})}
  if(url.pathname.endsWith('/user')){if(route.request().method()==='PUT'){assert.equal(route.request().postDataJSON().data.name,'tester');user.user_metadata={name:'tester'};}return route.fulfill({json:user});}
  return route.fulfill({json:{}});
 });
 await context.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/exchange'){const body=route.request().postDataJSON();assert.equal(body.provider,'supabase');assert.equal(body.token,token);assert.equal(user.user_metadata.name,'tester');exchangeCount++;return route.fulfill({json:{account:{id,name:user.user_metadata.name},token:'a'.repeat(48)}})}
  if(path==='/api/me/rooms')return route.fulfill({json:['ABC234','ABC235','ABC236','ABC237','ABC238'].map(code=>({code,snapshot:{game:{variant:'nine'}}}))});
  if(path==='/api/me')return route.fulfill({json:{id,name:user.user_metadata.name}});
  return route.fulfill({json:{ok:true}});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base);assert.equal(await page.locator('#guest-name').count(),0);await page.getByRole('button',{name:'Sign in with email',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Find my rooms',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Create linking code',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Google',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Apple',exact:true}).count(),0);assert.equal(await page.getByLabel('Email code',{exact:true}).count(),0);
 await page.getByLabel('Email',{exact:true}).fill('tester@example.test');await page.getByRole('button',{name:'Send sign-in link',exact:true}).click();await page.getByText('Check your email and open the sign-in link in this browser.',{exact:false}).waitFor();
 assert.equal(otpRequest.url.searchParams.get('redirect_to'),base);assert.equal(otpRequest.body.email,'tester@example.test');assert.ok(otpRequest.body.code_challenge);assert.equal(otpRequest.body.code_challenge_method,'s256');
 console.log('PASS email-only interface: no social/code controls; correct callback URL and PKCE challenge');
 const callback=await context.newPage();callback.on('pageerror',e=>errors.push(e.message));await callback.goto(base+'?code=test-callback');await callback.locator('.account-name').waitFor();assert.equal(await callback.getByLabel('Email',{exact:true}).count(),0);assert.equal(await callback.getByRole('button',{name:'Create linking code',exact:true}).count(),0);await callback.getByRole('button',{name:'Find my rooms',exact:true}).waitFor();await page.locator('.account-name').waitFor();assert.equal(await page.getByLabel('Email',{exact:true}).count(),0);assert.ok(exchangeCount>0);assert.equal(new URL(callback.url()).searchParams.has('code'),false);
 await callback.reload();await callback.getByRole('button',{name:'Account',exact:true}).click();await callback.locator('.account-name').waitFor();assert.match(await callback.locator('.account-panel').innerText(),/tester/);assert.ok(await callback.evaluate(()=>document.documentElement.scrollHeight<=innerHeight));
 await callback.getByRole('button',{name:'Close dialog'}).click();assert.equal(await callback.getByLabel('Player one',{exact:true}).inputValue(),'tester');await callback.getByRole('button',{name:'Account',exact:true}).click();
 await callback.getByRole('button',{name:'Find my rooms',exact:true}).click();await callback.getByRole('button',{name:'Next rooms',exact:true}).waitFor();assert.equal(await callback.getByRole('button',{name:/^Resume /}).count(),2);await callback.getByRole('button',{name:'Next rooms',exact:true}).click();assert.equal(await callback.getByRole('button',{name:/^Resume /}).count(),2);await callback.getByRole('button',{name:'Next rooms',exact:true}).click();assert.equal(await callback.getByRole('button',{name:/^Resume /}).count(),1);
 for(const [width,height]of[[320,480],[568,320],[390,844],[768,1024],[1440,900]]){await callback.setViewportSize({width,height});assert.ok(await callback.evaluate(()=>{const m=document.querySelector('.modal');return document.documentElement.scrollHeight<=innerHeight&&m.getBoundingClientRect().bottom<=innerHeight&&[...m.querySelectorAll('button,input')].every(el=>el.getBoundingClientRect().bottom<=innerHeight)}))}
 await callback.getByRole('button',{name:'Sign out',exact:true}).click();await callback.getByLabel('Email',{exact:true}).waitFor();assert.equal(await callback.getByRole('button',{name:'Find my rooms',exact:true}).count(),0);await page.getByLabel('Email',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Find my rooms',exact:true}).count(),0);
 console.log('PASS clean account states: login only before sign-in, no email after sign-in, paginated rooms, sign-out and five viewport sizes');
 console.log('PASS magic-link callback: new tab in same browser, code exchange, game session, refresh and mobile fit');
 const other=await browser.newContext();const invalid=await other.newPage();await invalid.goto(base+'?code=missing-verifier');await invalid.getByText(/sign-in link.*(another browser|could not be completed)/).waitFor();await other.close();await context.close();assert.deepEqual(errors,[]);
 console.log('PASS missing verifier: actionable error instead of silently accepting another browser’s callback');
}finally{await browser?.close();vite.kill('SIGTERM');await new Promise(resolve=>{if(vite.exitCode!==null)resolve();else vite.once('exit',resolve)})}
