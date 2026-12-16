import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.GAME_URL || 'http://localhost:5173/sare-bhare/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
const errors = [];
try {
  const sourceContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const destinationContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const source = await sourceContext.newPage();
  const destination = await destinationContext.newPage();
  for (const [page, name] of [[source, 'Source'], [destination, 'Destination']]) {
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.getByRole('button', { name: 'Play as guest' }).click();
    await page.getByLabel('Player one', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Start game', exact: true }).click();
  }
  await source.getByRole('button', { name: 'New game', exact: true }).click();
  await source.getByRole('button', { name: 'Online room', exact: true }).click();
  await source.getByLabel('Your name', { exact: true }).fill('Source');
  await source.getByRole('button', { name: 'Create private room', exact: true }).click();
  await source.getByRole('button', { name: 'Room & invite' }).waitFor();
  const roomCode = new URL(source.url()).hash.split('room=')[1];
  await source.getByRole('button', { name: 'Settings', exact: true }).click();
  await source.getByRole('button', { name: 'Create linking code' }).click();
  await source.locator('.account-panel strong').waitFor();
  const code = await source.locator('.account-panel strong').innerText();
  async function fits(page) {
    for(const [width,height]of[[320,480],[568,320],[390,844],[768,1024],[1440,900]]){
      await page.setViewportSize({width,height});
      await page.waitForFunction(()=>Math.abs(document.querySelector('.app').getBoundingClientRect().height-innerHeight)<2);
      const fit=await page.evaluate(()=>{const m=document.querySelector('.modal');return {pageH:document.documentElement.scrollHeight,vh:innerHeight,screenHeight:getComputedStyle(document.documentElement).getPropertyValue('--screen-height'),modal:m.getBoundingClientRect().toJSON(),backdrop:m.parentElement.getBoundingClientRect().toJSON(),scroll:m.scrollHeight,client:m.clientHeight,bad:[...m.querySelectorAll('button,input')].filter(el=>{const r=el.getBoundingClientRect();return r.bottom>innerHeight+1||r.right>innerWidth+1}).map(el=>el.textContent)}});
      assert.ok(fit.pageH<=fit.vh&&fit.scroll<=fit.client+1&&fit.bad.length===0,`Settings fit ${width}x${height}: ${JSON.stringify(fit)}`);
    }
    await page.setViewportSize({width:390,height:844});
  }
  await fits(source);
  const sourceId = await source.evaluate(() => JSON.parse(localStorage.getItem('sare-bhare.account.v1')).account.id);
  await destination.getByRole('button', { name: 'Settings', exact: true }).click();
  await destination.getByRole('button', { name: 'Enter linking code', exact: true }).click();
  await fits(destination);
  await destination.getByLabel('Code from the source device').fill(code);
  await destination.getByRole('button', { name: 'Request link', exact: true }).click();
  await destination.getByText('Request sent.', { exact: false }).waitFor();
  await source.getByRole('button', { name: 'Check destination' }).click();
  await source.getByRole('button', { name: /^Confirm Destination/ }).waitFor();
  await fits(source);
  await source.getByRole('button', { name: /^Confirm Destination/ }).click();
  await source.getByText('Linked.', { exact: false }).waitFor();
  // Guest linking stays in Settings. Registered-account room UI is covered by email.mjs.
  const recoveredId = await destination.evaluate(async code => {
    const saved = JSON.parse(localStorage.getItem('sare-bhare.account.v1'));
    const headers = { Authorization: `Bearer ${saved.token}`, 'Content-Type': 'application/json' };
    const account = await (await fetch('/api/me', { headers })).json();
    localStorage.setItem('sare-bhare.account.v1', JSON.stringify({ ...saved, account }));
    const response = await fetch(`/api/rooms/${code}/join`, { method:'POST', headers, body:JSON.stringify({name:account.name}) });
    if(!response.ok)throw new Error('Seat recovery failed');
    const session = await response.json();session.accountId=account.id;
    sessionStorage.setItem('sare-bhare.room.v1',JSON.stringify(session));
    history.replaceState(null,'',`${location.pathname}#room=${code}`);
    return account.id;
  }, roomCode);
  assert.equal(recoveredId, sourceId);
  await destination.reload();
  await destination.getByRole('button', { name: 'Room & invite' }).waitFor();
  assert.match(await destination.locator('.player-name').first().innerText(), /Source.*you/);
  assert.match(await destination.locator('.player-name').last().innerText(), /Waiting for a friend/);
  await destination.reload();
  await destination.getByRole('button', { name: 'Room & invite' }).waitFor();
  assert.match(await destination.locator('.player-name').first().innerText(), /Source.*you/);
  await destination.getByRole('button', { name: 'Account', exact: true }).click();
  assert.equal(await destination.getByRole('button', {name:'Create linking code',exact:true}).count(),0);
  assert.equal(await destination.getByRole('button', {name:'Find my rooms',exact:true}).count(),0);
  await destination.getByRole('button', {name:'Close dialog'}).click();
  await destination.getByRole('button', {name:'Settings',exact:true}).click();
  for(const [width,height]of[[320,480],[568,320],[390,844],[768,1024],[1440,900]]){
    await destination.setViewportSize({width,height});
    assert.ok(await destination.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.querySelector('.modal').getBoundingClientRect().bottom<=innerHeight));
  }
  assert.deepEqual(errors, []);
  console.log('PASS Settings: source-confirmed linking, shared identity, seat recovery and mobile refresh; Account stays free of linking');
} finally { await browser.close(); }
