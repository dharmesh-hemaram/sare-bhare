// Not run while the game ships one look: these exercise the Board & stones picker,
// which is hidden while STYLE_CHOICE is false in src/lib/skins.ts. Set it to true to run them.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { initialGame } from '../../shared/game.ts'
import { COLLECTIONS } from '../../src/lib/collections.ts'

const base=process.env.GAME_URL||'http://127.0.0.1:5173/sare-bhare/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',res=>{if(res.status()>=400 && res.request().resourceType()==='image')errors.push(res.url())})
  const button=name=>page.getByRole('button',{name})
  const ready=(skin,coin,count)=>page.locator(`.terrain-scene[data-scene="${skin}"][data-piece-style="${coin}"][data-piece-count="${count}"][data-animating="0"][data-ready=true][data-pieces-ready=true]`).waitFor()
  const open=()=>button('Board & stones').tap()
  const close=()=>button('Back to the board').tap()
  await page.goto(base)
  const game=initialGame()
  game.placed={P1:9,P2:9}
  for(const [owner,points] of [['P1',[0,1,3,7]],['P2',[8,9,10,12]]]){
    points.forEach((id,i)=>{game.board[id]=owner;game.stoneIds[id]=owner+'-'+(i+1)})
  }
  await page.evaluate(game=>{
    localStorage.setItem('sare-bhare.guest.v1',JSON.stringify({name:'Tester'}))
    localStorage.setItem('sare-bhare.local.v2',JSON.stringify({game,names:{P1:'One',P2:'Two'},started:true}))
  },game)
  await page.reload()
  await ready('manuscript','classic',8)
  await open()
  const board=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sare-bhare.local.v2')).game.board)
  const checkImages=()=>page.locator('.collection-preview img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
  for(const [i,set] of COLLECTIONS.entries()){
    if(i && i%4===0) await button('More sets').tap()
    await checkImages()
    const option=page.locator('.theme-option').filter({hasText:set.name})
    await option.tap()
    await ready(set.id,set.coin,8)
    assert.equal(await option.getAttribute('aria-pressed'),'true')
    assert.deepEqual(await board(),game.board)
  }
  console.log('PASS all matched sets, previews and in-game position preservation')
  for(const [width,height] of [[320,480],[390,844],[568,320],[768,1024],[1366,768],[1920,1080]]){
    await page.setViewportSize({width,height})
    for(const tab of [/Board themes/,/Coin styles/,/^Sets/]){
      await button(tab).tap()
      await checkImages()
      const fits=await page.evaluate(()=>{
        const modal=document.querySelector('.modal')
        return modal.scrollHeight<=modal.clientHeight+1 && document.documentElement.scrollHeight<=innerHeight &&
          [...modal.querySelectorAll('button')].every(b=>{
            const r=b.getBoundingClientRect()
            return r.left>=0 && r.top>=0 && r.bottom<=innerHeight && r.right<=innerWidth && b.scrollWidth<=b.clientWidth+1
          })
      })
      assert.ok(fits,width+'x'+height+' '+tab)
    }
  }
  console.log('PASS all tabs at six viewport sizes')
  await page.setViewportSize({width:390,height:844})
  await button(/Coin styles/).tap()
  await button(/Sky lanterns/).tap()
  await ready('fjord','lantern',8)
  await button(/Board themes/).tap()
  await button('Previous themes').tap()
  await button(/Cricket Oval/).tap()
  await ready('oval','lantern',8)
  await close()
  await page.reload()
  await ready('oval','lantern',8)
  await page.locator('[data-point="3"]').tap()
  await page.locator('[data-point="2"]').tap()
  await page.waitForFunction(()=>JSON.parse(document.querySelector('.terrain-scene').dataset.piecePositions).some(a=>a.phase==='move'))
  await ready('oval','lantern',8)
  await page.locator('[data-point="8"]').tap()
  await ready('oval','lantern',7)
  assert.equal((await board())[2],'P1')
  assert.equal((await board())[8],null)
  assert.deepEqual(errors,[])
  console.log('PASS mixing, persistence, animated movement and capture')
} finally {await browser.close()}
