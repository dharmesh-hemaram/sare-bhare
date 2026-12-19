import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { initialGame, getVariant } from '../../shared/game.ts';
const base=process.env.GAME_URL||'http://localhost:5173/sare-bhare/';
const launch=()=>chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
let browser=await launch();
const errors=[];let cases=0;
// The game ships one look (STYLE_CHOICE=false in src/lib/skins.ts): Woodland board, classic coins.
const styles=['classic'];
const count=async p=>Number(await p.locator('.terrain-scene').getAttribute('data-piece-count'));
const positions=async p=>JSON.parse(await p.locator('.terrain-scene').getAttribute('data-piece-positions'));
async function settled(p){await p.waitForFunction(()=>document.querySelector('.terrain-scene')?.dataset.animating==='0');}
function fixture(variant){const state=initialGame(variant),n=getVariant(variant).stones;state.placed={P1:n,P2:n};for(const[player,points]of[['P1',variant==='three'?[0,1,5]:[0,1,3,7]],['P2',variant==='three'?[3,6,7]:[8,9,10,12]]])points.forEach((id,i)=>{state.board[id]=player;state.stoneIds[id]=`${player}-${i+1}`});return state;}
async function load(p,state,style='classic',theme='wood'){
 if(p.url()==='about:blank')await p.goto(base);await p.evaluate(({state,style,theme})=>{localStorage.setItem('sare-bhare.guest.v1',JSON.stringify({name:'Tester'}));localStorage.setItem('sare-bhare.local.v2',JSON.stringify({game:state,names:{P1:'Player one',P2:'Player two'},started:true}));localStorage.setItem('sare-bhare.coins.v1',style);localStorage.setItem('sare-bhare.style.v1',theme)}, {state,style,theme});await p.reload();await p.locator(`.terrain-scene[data-ready=true][data-pieces-ready=true][data-piece-style="${style}"]`).waitFor();await settled(p);
}
async function fits(p,label){const result=await p.evaluate(()=>{const bad=[...document.querySelectorAll('button,input,.board-shell,.player-card')].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.height&&getComputedStyle(el).visibility!=='hidden'&&(r.bottom>innerHeight+2||r.right>innerWidth+2||r.top < -2||r.left< -2)}).map(el=>el.textContent);return{bad,h:document.documentElement.scrollHeight,w:document.documentElement.scrollWidth,vh:innerHeight,vw:innerWidth}});assert.deepEqual(result.bad,[],label);assert.ok(result.h<=result.vh&&result.w<=result.vw,label+' no scroll');}
try{
 const options={viewport:{width:1100,height:900}};
 let context=await browser.newContext(options);
 // Isolate WebGL surfaces per family so Chrome can release the previous render buffers.
 async function gamePage(){
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  return page;
 }
 for(const style of styles){
  const page=await gamePage();
  for(const variant of['three','six','nine','twelve']){
   await page.emulateMedia({reducedMotion:variant==='nine'?'no-preference':'reduce'});await load(page,fixture(variant),style);const before=await count(page);const source=variant==='three'?5:3;
   if(variant==='nine'){await page.locator(`[data-point="${source}"]`).focus();await page.keyboard.press('Enter');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');}
   else{await page.locator(`[data-point="${source}"]`).click();await page.locator('[data-point="2"]').click();}
   if(variant==='nine')await page.waitForFunction(()=>JSON.parse(document.querySelector('.terrain-scene').dataset.piecePositions).some(a=>a.phase==='move'));
   await settled(page);const actor=(await positions(page)).find(a=>a.id==='P1-3');assert.equal(actor.node,2);assert.equal(actor.x,45);assert.equal(actor.z,-45);assert.equal(await count(page),before);
   if(variant!=='three'){await page.locator('[data-point="8"]').click();await settled(page);assert.equal(await count(page),before-1);assert.ok(!(await positions(page)).some(a=>a.captured));assert.ok(!(await positions(page)).some(a=>a.id==='P2-1'));}
   else assert.match(await page.locator('.turn-title').innerText(),/wins/);
   cases++;
  }
  await page.close();
  console.log(`PASS ${style}: all4variants, movement, landing, capture/win`);
 }
 // Give the long-running motion and multiplayer checks a fresh GPU process.
 await browser.close();
 browser=await launch();
 context=await browser.newContext(options);
 const page=await gamePage();
 await page.emulateMedia({reducedMotion:'no-preference'});await load(page,initialGame());await page.locator('[data-point="0"]').click();await page.locator('[data-point="8"]').click();await settled(page);assert.equal(await count(page),2);await page.reload();await page.locator('.terrain-scene[data-pieces-ready=true]').waitFor();await settled(page);assert.equal(await count(page),2);
 await load(page,fixture('nine'));await page.locator('[data-point="3"]').click();await page.locator('[data-point="2"]').click();await page.getByRole('button',{name:'New game',exact:true}).click();await page.getByRole('button',{name:'Start game',exact:true}).click();await page.locator('.terrain-scene[data-pieces-ready=true]').waitFor();await page.waitForTimeout(1100);assert.equal(await count(page),0);await page.locator('[data-point="0"]').click();await settled(page);assert.equal(await count(page),1);
 console.log('PASS rapid placement, refresh, new-game reset during motion, reused stone IDs');
 await load(page,fixture('nine'));await page.locator('[data-point="3"]').click();await page.locator('[data-point="2"]').click();await page.emulateMedia({reducedMotion:'reduce'});await settled(page);assert.equal((await positions(page)).find(a=>a.id==='P1-3').z,-45);
 assert.equal(await page.getByRole('button',{name:'Board & stones'}).count(),0,'No style picker');assert.equal(await page.locator('.terrain-scene').getAttribute('data-scene'),'wood');assert.equal(await count(page),8);assert.equal(new Set((await positions(page)).map(a=>a.id)).size,8);
 for(const [w,h]of[[320,480],[390,844],[568,320],[768,1024],[1366,768],[3840,2160]]){await page.setViewportSize({width:w,height:h});await page.waitForFunction(()=>Math.abs(document.querySelector('.app').getBoundingClientRect().height-innerHeight)<2);await fits(page,`${w}x${h}`);}
 const full=initialGame('twelve');full.placed={P1:12,P2:12};full.draw=true;full.result='Full board';for(let i=0;i<24;i++){const owner=i%2?'P2':'P1';full.board[i]=owner;full.stoneIds[i]=`${owner}-${Math.floor(i/2)+1}`}
 await page.setViewportSize({width:320,height:480});await load(page,full);assert.equal(await count(page),24);await fits(page,'24 figures and draw controls');await page.getByRole('button',{name:'Change game',exact:true}).click();await fits(page,'small-screen new-game setup');await page.getByRole('button',{name:'Back to game',exact:true}).click();
 console.log('PASS reduced motion, fixed Woodland look, six viewport sizes,24figures,endgame controls');
 // Both screens show the same fixed look; the server owns the board.
 const hc=await browser.newContext({viewport:{width:568,height:320}}),gc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const host=await hc.newPage(),guest=await gc.newPage();
 for(const p of[host,guest]){p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.getByRole('button',{name:'Play as guest'}).click();}
 await host.getByRole('button',{name:'Online room',exact:true}).click();await host.getByLabel('Your name',{exact:true}).fill('Host');await host.getByRole('button',{name:'Create private room',exact:true}).click();await host.locator('.terrain-scene[data-pieces-ready=true]').waitFor();await host.getByRole('button',{name:'Room & invite'}).click();const code=await host.locator('.room-code').innerText();await host.getByRole('button',{name:'Close dialog'}).click();
 await guest.getByRole('button',{name:'Have a room code? Join a friend'}).click();await guest.getByLabel('Your name').fill('Friend');await guest.getByLabel('Room code').fill(code);await guest.getByRole('button',{name:'Join room',exact:true}).click();await guest.locator('.terrain-scene[data-pieces-ready=true]').waitFor();await host.waitForFunction(()=>document.querySelector('[data-point="0"]').getAttribute('aria-disabled')==='false');
 for(const[p,id]of[[host,0],[guest,8],[host,1],[guest,9],[host,2]]){await p.locator(`[data-point="${id}"]`).click();await host.locator(`[data-point="${id}"].occupied`).waitFor();await guest.locator(`[data-point="${id}"].occupied`).waitFor();}
 await host.locator('[data-point="8"]').click();await settled(host);await settled(guest);assert.equal(await count(host),4);assert.equal(await count(guest),4);for(const p of[host,guest])assert.equal(await p.locator('.terrain-scene').getAttribute('data-piece-style'),'classic');
 await host.locator('[data-point="3"]').dispatchEvent('click');assert.equal(await count(host),4,'Wrong-turn clicks cannot add a piece');await host.reload();await host.locator('.terrain-scene[data-pieces-ready=true]').waitFor();await settled(host);assert.equal(await count(host),4);
 await host.getByRole('button',{name:'Resign game',exact:true}).click();await host.getByRole('dialog').getByRole('button',{name:'Resign game',exact:true}).click();await guest.getByText('Friend wins.',{exact:true}).waitFor();await host.getByRole('button',{name:'Play again together'}).click();await guest.getByRole('button',{name:'Accept rematch'}).click();await host.waitForFunction(()=>document.querySelector('.terrain-scene').dataset.pieceCount==='0');await guest.waitForFunction(()=>document.querySelector('.terrain-scene').dataset.pieceCount==='0');
 await host.locator('[data-point="0"]').click();await settled(host);await settled(guest);assert.equal(await count(host),1);assert.equal(await count(guest),1);await fits(host,'online landscape');await fits(guest,'online mobile');await gc.close();await host.getByRole('button',{name:'Leave room'}).waitFor();assert.equal(await host.locator('[data-point="1"]').getAttribute('aria-disabled'),'true');await hc.close();
 console.log('PASS two-player online: synced placement/capture,refresh,wrong-turn rejection,resign,mutual rematch,disconnect pause');
 await context.close();assert.deepEqual(errors,[]);console.log(`PASS ${cases} style×variant cases and extended browser regressions; no runtime/WebGL errors`);
}finally{await browser.close()}
