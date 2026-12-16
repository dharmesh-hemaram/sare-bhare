import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.GAME_URL || 'http://localhost:5173/sare-bhare/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
const errors = [];
const sizes = [[320,480],[568,320],[390,844],[844,390],[768,1024],[1440,900],[3840,2160]];
async function fits(page, context) {
  await page.waitForFunction(() => Math.abs(document.querySelector('.app').getBoundingClientRect().height-(window.visualViewport?.height || innerHeight))<2);
  const result = await page.evaluate(() => {
    const scope = document.querySelector('.modal') || document.querySelector('main');
    const bad = [...scope.querySelectorAll('button,input,.player-card,.board-shell')].filter(el => {
      const r=el.getBoundingClientRect(); if(!r.width || !r.height) return false;
      return r.top<0 || r.bottom>(window.visualViewport?.height || innerHeight)+1 || r.left<0 || r.right>innerWidth+1;
    }).map(el=>el.textContent || el.id);
    return {bad, overflow:scope.scrollHeight>scope.clientHeight+1, pageOverflow:document.documentElement.scrollHeight>innerHeight};
  });
  assert.deepEqual(result,{bad:[],overflow:false,pageOverflow:false},context);
}
try {
  for (const [width,height] of sizes) {
    const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);
    assert.equal(await page.locator('main input').count(),0,'Welcome does not ask for player names');
    await fits(page,`entry ${width}x${height}`);
    await page.getByRole('button',{name:'Sign in with email',exact:true}).click();
    await page.getByLabel('Email',{exact:true}).waitFor();await fits(page,`email ${width}x${height}`);
    if (width===390) {
      await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{value:240,configurable:true});window.dispatchEvent(new Event('resize'));});
      await fits(page,'email with reduced visual viewport');
      await page.evaluate(()=>{delete visualViewport.height;window.dispatchEvent(new Event('resize'));});
    }
    await page.getByRole('button',{name:'Close dialog'}).click();
    await page.getByRole('button',{name:'Play as guest',exact:true}).click();
    await page.getByLabel('Player one',{exact:true}).fill('Asha');
    await page.getByLabel('Player two',{exact:true}).fill('Ravi');
    await fits(page,`local setup ${width}x${height}`);
    if (width===390) {
      await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{value:240,configurable:true});window.dispatchEvent(new Event('resize'));});
      await fits(page,'name setup with reduced visual viewport');
      await page.evaluate(()=>{delete visualViewport.height;window.dispatchEvent(new Event('resize'));});
    }

    await page.getByRole('button',{name:'Online room',exact:true}).click();
    assert.equal(await page.getByLabel('Player two',{exact:true}).count(),0);
    await page.getByLabel('Your name',{exact:true}).fill('Host');
    await fits(page,`online setup ${width}x${height}`);
    await page.getByRole('button',{name:'Same device',exact:true}).click();
    await page.getByRole('button',{name:'Start game',exact:true}).click();
    await page.locator('[data-point="0"]').click();await page.locator('[data-point="0"].occupied').waitFor();
    const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('sare-bhare.local.v2')).game);
    await page.getByRole('button',{name:'Edit player two name',exact:true}).click();
    await page.getByLabel('Player two',{exact:true}).fill('  Meera  ');
    await fits(page,`rename ${width}x${height}`);
    await page.getByRole('button',{name:'Save names',exact:true}).click();
    assert.equal(await page.locator('.player-name').last().innerText(),'Meera');
    assert.match(await page.locator('.turn-title').innerText(),/Meera/);
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('sare-bhare.local.v2')).names.P2==='Meera');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sare-bhare.local.v2')).game),before,'Rename preserves board, turn and history');
    await page.getByRole('button',{name:'Edit player two name',exact:true}).click();
    await page.getByLabel('Player two',{exact:true}).fill('Discard');await page.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(await page.locator('.player-name').last().innerText(),'Meera');
    await page.reload();await page.locator('[data-point="0"].occupied').waitFor();
    assert.equal(await page.locator('.player-name').first().innerText(),'Asha');assert.equal(await page.locator('.player-name').last().innerText(),'Meera');
    await fits(page,`match ${width}x${height}`);
    await page.getByRole('button',{name:'New game',exact:true}).click();await fits(page,`replacement setup ${width}x${height}`);
    assert.equal(await page.getByLabel('Player two',{exact:true}).inputValue(),'Meera');
    await page.getByRole('button',{name:'Back to game',exact:true}).click();await page.locator('[data-point="0"].occupied').waitFor();
    await context.close();console.log(`PASS welcome, match names, rename, cancel and persistence: ${width}x${height}`);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
