import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.GAME_URL || 'http://localhost:5173/sare-bhare/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const contexts = [];
const errors = [];

async function player(name) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, reducedMotion: 'reduce' });
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await page.getByLabel('Player one', { exact: true }).fill(name);
  return page;
}

async function prepareJoin(page, code, name) {
  await page.getByRole('button', { name: 'Have a room code? Join a friend' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Room code').fill(code);
}

try {
  const local = await player('Local');
  await local.getByRole('button', { name: '3 stones', exact: true }).click();
  await local.getByRole('button', { name: 'Start game', exact: true }).click();
  await local.locator('[data-point="0"]').click();
  await local.locator('[data-point="0"].occupied').waitFor();
  await local.reload();
  await local.locator('[data-point="0"].occupied').waitFor();
  await local.getByRole('button', { name: 'New game', exact: true }).click();
  await local.getByRole('button', { name: 'Start game', exact: true }).click();
  assert.equal(await local.locator('[data-point="0"].occupied').count(), 0);
  console.log('PASS guest local game: choose variant, play, refresh and replace');

  const host = await player('Host');
  await host.getByRole('button', { name: 'Online room', exact: true }).click();
  await host.getByLabel('Your name', { exact: true }).fill('Host');
  await host.getByRole('button', { name: '3 stones', exact: true }).click();
  await host.getByRole('button', { name: 'Create private room', exact: true }).click();
  await host.getByRole('button', { name: 'Room & invite' }).waitFor();
  const code = new URL(host.url()).hash.split('room=')[1];
  assert.match(code, /^[A-Z2-9]{6}$/);
  const oldSeatToken = await host.evaluate(() => JSON.parse(sessionStorage.getItem('sare-bhare.room.v1')).token);
  const first = await player('First');
  const second = await player('Second');
  await Promise.all([prepareJoin(first, code, 'First'), prepareJoin(second, code, 'Second')]);
  await Promise.all([first, second].map(page => page.getByRole('button', { name: 'Join room', exact: true }).click()));
  await Promise.all([first, second].map(page => page.waitForFunction(() =>
    Boolean(document.querySelector('.form-error') || document.querySelector('.match-page')))));
  const joined = await Promise.all([first, second].map(page => page.locator('.match-page').count()));
  assert.equal(joined[0] + joined[1], 1, 'Only one player may win the last seat');
  const guest = joined[0] ? first : second;
  const rejected = joined[0] ? second : first;
  assert.match(await rejected.getByRole('dialog').locator('.form-error').innerText(), /already has two players/);
  await host.waitForFunction(() => document.querySelector('[data-point="0"]')?.getAttribute('aria-disabled') === 'false');
  await host.locator('[data-point="0"]').click();
  await guest.locator('[data-point="0"].occupied').waitFor();
  assert.match(await guest.locator('.match-meta').innerText(), /3 stones/);
  await guest.reload();
  await guest.locator('[data-point="0"].occupied').waitFor();
  await guest.waitForFunction(() => document.querySelector('[data-point="1"]')?.getAttribute('aria-disabled') === 'false');

  const recovered = await host.context().newPage();
  recovered.on('pageerror', error => errors.push(error.message));
  await recovered.goto(base);
  await prepareJoin(recovered, code, 'Host');
  await recovered.getByRole('button', { name: 'Join room', exact: true }).click();
  await recovered.locator('[data-point="0"].occupied').waitFor();
  assert.match(await recovered.locator('.player-name').first().innerText(), /Host.*you/);
  const oldSeatStatus = await recovered.evaluate(async ({ code, token }) =>
    (await fetch(`/api/rooms/${code}/snapshot`, { headers: { Authorization: `Bearer ${token}` } })).status,
  { code, token: oldSeatToken });
  assert.equal(oldSeatStatus, 401, 'Seat recovery invalidates the old room token');
  const guestContext = guest.context();
  await guestContext.close();
  contexts.splice(contexts.indexOf(guestContext), 1);
  await recovered.getByRole('button', { name: 'Leave room' }).waitFor();
  assert.equal(await recovered.locator('[data-point="1"]').getAttribute('aria-disabled'), 'true');
  console.log('PASS private room: simultaneous last-seat race, full-room rejection, sync, refresh, recovery and disconnect');
  assert.deepEqual(errors, []);
} finally {
  for (const context of contexts) await context.close();
  await browser.close();
}
