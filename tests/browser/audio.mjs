import assert from 'node:assert/strict';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { initialGame } from '../../shared/game.ts';
const base=process.env.GAME_URL||'http://localhost:5173/sare-bhare/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
const errors=[];
// Count actual scheduled Web Audio voices, preserving the browser's real audio graph.
const instrument=()=>{
    window.__voices=[];window.__contexts=[];
    const Native=window.AudioContext;
    window.AudioContext=class extends Native {
      constructor(options){super(options);window.__contexts.push(this)}
      createOscillator(){const node=super.createOscillator(),start=node.start.bind(node);node.start=(...args)=>{window.__voices.push({at:args[0],hz:node.frequency.value});start(...args)};return node}
    };
  };
try {
  const context=await browser.newContext();
  await context.addInitScript(instrument);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);await page.evaluate(state=>{
    localStorage.setItem('sare-bhare.guest.v1',JSON.stringify({name:'Audio tester'}));
    localStorage.setItem('sare-bhare.local.v2',JSON.stringify({game:state,names:{P1:'One',P2:'Two'},started:true}));
  },initialGame());await page.reload();
  await page.locator('[data-point="0"]').click();assert.equal(await page.evaluate(()=>window.__voices.length),0,'Muted by default');
  await page.getByRole('button',{name:'Turn sound on'}).click();await page.waitForFunction(()=>window.__voices.length>0);assert.equal(await page.evaluate(()=>window.__contexts.length),1);
  await page.evaluate(()=>window.__voices=[]);await page.locator('[data-point="8"]').click();await page.waitForFunction(()=>window.__voices.length>0);await page.waitForTimeout(400);const placeVoices=await page.evaluate(()=>window.__voices.length);await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>window.__voices.length),placeVoices,'A placement plays once');
  await page.locator('[data-point="8"]').click();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.__voices.length),placeVoices,'Illegal placement stays silent');
  await page.getByRole('button',{name:'Turn sound off'}).click();assert.equal(await page.evaluate(()=>window.__contexts[0].state),'suspended');
  await page.locator('[data-point="1"]').click();assert.equal(await page.evaluate(()=>window.__voices.length),placeVoices);
  await page.reload();assert.equal(await page.getByRole('button',{name:'Turn sound on'}).count(),1);assert.equal(await page.evaluate(()=>window.__voices.length),0,'Restored game stays silent');
  await page.getByRole('button',{name:'Turn sound on'}).click();await page.waitForFunction(()=>window.__voices.length>0);await page.reload();assert.equal(await page.getByRole('button',{name:'Turn sound off'}).count(),1);assert.equal(await page.evaluate(()=>window.__voices.length),0,'Enabled preference persists without autoplaying the saved board');
  console.log('PASS audio: gesture unlock, single context, mute, stored preference, no duplicate/illegal/restored move sounds');
  // Real stereo PCM rendering checks every family/material score for silence and clipping.
  const bundle=await build({configFile:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:fileURLToPath(new URL('./audioHarness.ts',import.meta.url)),name:'AudioTest',formats:['iife']}}});
  await page.addScriptTag({content:(Array.isArray(bundle)?bundle[0]:bundle).output[0].code});
  const stats=await page.evaluate(async()=>{
    const {soundScore,renderScore}=window.AudioTest;
    const samples=[];
    for(const style of ['classic','animal','robot','human','bird','skull'])for(const skin of ['wood','glass','beach','rocks'])for(const event of ['place','move','capture']){
      const ctx=new OfflineAudioContext(2,48000*2,48000),gain=ctx.createGain();gain.gain.value=.58;gain.connect(ctx.destination);
      renderScore(ctx,gain,soundScore({event,pan:.35,mill:event==='place'},{style,skin,reduced:false}),.01);
      const out=await ctx.startRendering();let peak=0,energy=0,left=0,right=0;
      for(let c=0;c<2;c++){const data=out.getChannelData(c);for(const v of data){peak=Math.max(peak,Math.abs(v));energy+=v*v;if(c===0)left+=v*v;else right+=v*v}}
      samples.push({style,skin,event,peak,rms:Math.sqrt(energy/(out.length*2)),left,right});
    }
    return samples;
  });
  for(const s of stats){assert.ok(s.peak>.01&&s.peak<.7,JSON.stringify(s));assert.ok(s.rms>.001);assert.ok(s.right>s.left,'Stereo placement is gentle but directional')}
  console.log(`PASS ${stats.length} offline stereo renders: audible, bounded peaks, directional output, no clipping`);
  await context.close();
  const hc=await browser.newContext(),gc=await browser.newContext();
  await hc.addInitScript(instrument);await gc.addInitScript(instrument);
  const host=await hc.newPage(),guest=await gc.newPage();
  for(const p of[host,guest]){p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.getByRole('button',{name:'Play as guest'}).click();await p.getByRole('button',{name:'Turn sound on'}).click();await p.waitForFunction(()=>window.__voices.length>0)}
  await host.getByRole('button',{name:'Online room',exact:true}).click();await host.getByLabel('Your name',{exact:true}).fill('Host');await host.getByRole('button',{name:'Create private room',exact:true}).click();await host.getByRole('button',{name:'Room & invite'}).click();const code=await host.locator('.room-code').innerText();await host.getByRole('button',{name:'Close dialog'}).click();
  await guest.getByRole('button',{name:'Have a room code? Join a friend'}).click();await guest.getByLabel('Your name').fill('Friend');await guest.getByLabel('Room code').fill(code);await guest.getByRole('button',{name:'Join room',exact:true}).click();await host.waitForFunction(()=>document.querySelector('[data-point="0"]').getAttribute('aria-disabled')==='false');
  for(const p of[host,guest])await p.evaluate(()=>window.__voices=[]);
  await host.locator('[data-point="0"]').click();for(const p of[host,guest])await p.waitForFunction(()=>window.__voices.length===2);await host.waitForTimeout(300);for(const p of[host,guest])assert.equal(await p.evaluate(()=>window.__voices.length),2,'HTTP and SSE must not duplicate a live action');
  await guest.reload();await guest.locator('[data-point="0"].occupied').waitFor();assert.equal(await guest.evaluate(()=>window.__voices.length),0,'Reconnect does not replay the prior online move');
  await guest.getByRole('button',{name:'Turn sound off'}).click();await guest.getByRole('button',{name:'Turn sound on'}).click();await guest.waitForFunction(()=>window.__voices.length>0);for(const p of[host,guest])await p.evaluate(()=>window.__voices=[]);
  await guest.locator('[data-point="8"]').click();for(const p of[host,guest])await p.waitForFunction(()=>window.__voices.length===2);
  await guest.getByRole('button',{name:'Turn sound off'}).click();await host.locator('[data-point="1"]').click();await host.waitForFunction(()=>window.__voices.length===4);await host.waitForTimeout(200);assert.equal(await guest.evaluate(()=>window.__voices.length),2,'Each online player controls their own mute');
  await hc.close();await gc.close();assert.deepEqual(errors,[]);
  console.log('PASS online audio: both players hear live actions exactly once, reconnect stays silent, independent mute');
} finally {await browser.close()}
