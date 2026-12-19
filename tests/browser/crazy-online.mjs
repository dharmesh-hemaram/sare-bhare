import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createGameServer} from '../../server/index.ts'
const root=await mkdtemp(join(tmpdir(),'sare-online-'))
execFileSync('unzip',['-q','dist-ssr/Sare-Bhare-CrazyGames.zip','-d',root])
const app=createGameServer({distDir:root,requireIdentity:true})
await new Promise(r=>app.server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+app.server.address().port+'/sare-bhare/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[]
async function player(name,code,instant=false) {
  const p=await browser.newPage({viewport:name==='Mira'?{width:960,height:540}:{width:390,height:844},hasTouch:true})
  p.setDefaultTimeout(8500)
  p.on('pageerror',e=>errors.push(e.message))
  if(name)await p.addInitScript(({name,code,instant})=>{
    const log=window.events=[]
    window.CrazyGames={SDK:{init:async()=>{},user:{
      isUserAccountAvailable:true,getUser:async()=>({username:name}),addAuthListener(){},removeAuthListener(){}
    },game:{
      isInstantMultiplayer:instant,settings:{muteAudio:true},getInviteParam:()=>code,
      addSettingsChangeListener(fn){window.settings=fn},removeSettingsChangeListener(){},
      addJoinRoomListener(fn){window.join=fn},removeJoinRoomListener(){},
      updateRoom:r=>log.push(r),leftRoom:()=>log.push('left'),
      gameplayStart:()=>log.push('playing'),gameplayStop:()=>log.push('stopped'),
      inviteLink:({roomId})=>'https://example.invalid/?roomId='+roomId
    }}}
  },{name,code,instant})
  await p.goto(base)
  return p
}
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const tap=(p,i)=>p.locator('[data-point="'+i+'"]').tap()
try{
  const h=await player('Mira',null,true)
  await h.locator('#online-player-name').waitFor()
  assert.equal(await h.locator('#online-player-name').inputValue(),'Mira')
  assert.equal(await button(h,'Turn sound on').isDisabled(),true)
  await button(h,'Create private room').tap()
  await h.waitForFunction(()=>window.events.some(r=>r.isJoinable))
  const code=await h.evaluate(()=>window.events.find(r=>r.isJoinable).inviteParams.roomId)
  await button(h,'Room & invite').tap()
  assert.equal(await h.locator('.room-code').innerText(),code)
  await button(h,'Close dialog').tap()
  const g=await player('Arjun',code)
  await g.locator('#room-code').waitFor()
  assert.equal(await g.locator('#room-code').inputValue(),code)
  await button(g,'Join room').tap()
  await h.waitForFunction(()=>window.events.some(r=>r.isJoinable===false)&&window.events.includes('playing'))
  await g.waitForFunction(()=>window.events.includes('playing'))
  await h.getByText('Arjun',{exact:true}).first().waitFor()
  console.log('PASS SDK fixture, instant multiplayer, invite, mute, names and room events')
  for(const [p,i] of [[h,0],[g,8],[h,1],[g,9],[h,2]]){
    await tap(p,i)
    for(const screen of [h,g])await screen.locator('[data-point="'+i+'"].occupied').waitFor()
  }
  await tap(h,8)
  for(const screen of [h,g])await screen.locator('.terrain-scene[data-piece-count="4"]').waitFor()
  await g.reload()
  await g.locator('.terrain-scene[data-piece-count="4"]').waitFor()
  await g.waitForFunction(()=>window.events.includes('playing'))
  await button(h,'Resign game').tap()
  await h.getByRole('dialog').getByRole('button',{name:'Resign game'}).tap()
  await button(h,'Play again together').tap()
  await button(g,'Accept rematch').tap()
  await h.locator('.terrain-scene[data-piece-count="0"]').waitFor()
  await g.close()
  await button(h,'Leave room').tap()
  await h.waitForFunction(()=>window.events.includes('left'))
  await h.evaluate(()=>window.join({roomId:'ABC234'}))
  assert.equal(await h.locator('#room-code').inputValue(),'ABC234')
  await h.close()
  console.log('PASS online placement, mill, capture, refreshed seat, resign, rematch, leave and join listener')
  const host=await player(null)
  await button(host,'Change game').tap()
  await button(host,'Online room').tap()
  await button(host,'Create private room').tap()
  await button(host,'Room & invite').tap()
  const friend=await player(null)
  await button(friend,'Change game').tap()
  await button(friend,'Online room').tap()
  await button(friend,'Have a room code? Join a friend').tap()
  await friend.locator('#room-code').fill(await host.locator('.room-code').innerText())
  await button(friend,'Join room').tap()
  await button(host,'Close dialog').tap()
  await host.locator('[data-point="0"][aria-disabled="false"]').waitFor()
  await tap(host,0)
  await friend.locator('[data-point="0"].occupied').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS guest code join without SDK, phone to phone')
}finally{await browser.close();await app.close();await rm(root,{recursive:true,force:true})}
