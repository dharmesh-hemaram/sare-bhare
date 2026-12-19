import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {join,extname} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
const root=await mkdtemp(join(tmpdir(),'sare-basic-'))
execFileSync('unzip',['-q','dist-ssr/Sare-Bhare-CrazyGames.zip','-d',root])
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'}
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/'){
    res.setHeader('Content-Type','text/html')
    return res.end('<style>body{margin:0}iframe{width:100%;height:100%;border:none}</style><iframe src="/embed/game/index.html"></iframe>')
  }
  try {
    if(!path.startsWith('/embed/game/'))throw Error()
    const data=await readFile(join(root,path.slice(12)))
    res.setHeader('Content-Type',mime[extname(path)])
    res.end(data)
  }catch{res.writeHead(404);res.end()}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port+'/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
try{
  for(const [width,height,solo] of [[390,844,true],[960,540,false],[568,320,true],[1280,720,false]]){
    const p=await browser.newPage({viewport:{width,height},hasTouch:true})
    p.setDefaultTimeout(7000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await p.route('**/*',r=>{
      if(r.request().url().startsWith(base))return r.continue()
      errors.push(r.request().url());return r.abort()
    })
    await p.goto(base)
    const frame=p.frameLocator('iframe')
    const button=name=>frame.getByRole('button',{name})
    const play=i=>frame.locator('[data-point="'+i+'"]').tap()
    const fits=async()=>assert.ok(await frame.locator('.app').evaluate(el=>[...el.querySelectorAll('button,input,.board-shell')].every(n=>{
      const r=n.getBoundingClientRect()
      return !r.height || (r.left>=-1 && r.top>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1)
    })),width+'x'+height)
    // First visit: one Play button, the full setup behind Change game.
    await button(/^Play$/).waitFor()
    assert.equal(await button('Computer').count(),0)
    await fits()
    await button('Change game').tap()
    await button('Computer').waitFor()
    assert.equal(await button(/account|join a friend/i).count(),0)
    await fits()
    if(!solo)await button('Same device').tap()
    await button('3 stones').tap()
    await button('Start game').tap()
    await frame.locator('.terrain-scene[data-ready=true]').waitFor()
    await play(0)
    if(solo){
      await frame.locator('.terrain-scene[data-piece-count="2"]').waitFor()
      // Undo takes back the player's stone and the computer's reply.
      await button('Undo').tap()
      await frame.locator('.terrain-scene[data-piece-count="0"]').waitFor()
      assert.ok(await button('Undo').isDisabled())
      await play(0)
      await frame.locator('.terrain-scene[data-piece-count="2"]').waitFor()
      await p.reload()
      await frame.locator('.terrain-scene[data-piece-count="2"]').waitFor()
    }else{
      for(const i of [3,1,4,2])await play(i)
      await frame.getByText(/wins\./).first().waitFor()
      await frame.getByText('Player one made the first line of three.').waitFor({state:'attached'})
      await frame.locator('.celebration').waitFor({state:'attached'})
      await frame.getByText('Score 1 – 0').waitFor()
      await fits()
      // Play again keeps the settings and hands the first move to the other player.
      await button('Play again').tap()
      await frame.getByText('Player two’s turn.').waitFor()
      await frame.locator('.terrain-scene[data-piece-count="0"]').waitFor()
    }
    await fits()
    // One fixed look: Woodland board, classic coins, no style picker.
    assert.equal(await button('Board & stones').count(),0)
    await frame.locator('.terrain-scene[data-scene=wood][data-piece-style=classic]').waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS packaged iframe',width,height,solo?'computer + restore':'two players + win')
    await p.close()
  }
}finally{await browser.close();server.close();await rm(root,{recursive:true,force:true})}
