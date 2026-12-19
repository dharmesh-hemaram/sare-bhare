import {chromium} from 'playwright'
import {initialGame} from '../shared/game.ts'
import {execFileSync} from 'node:child_process'
import {mkdir} from 'node:fs/promises'

const base=process.env.GAME_URL || 'http://127.0.0.1:5188/crazygames/'
const launch=()=>chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
const dir='dist-ssr/store'
await mkdir(dir+'/takes',{recursive:true})
function ff(...args){execFileSync('ffmpeg',['-loglevel','error','-y',...args])}
let browser
try{
  for(const [name,width,height] of [['landscape',1920,1080],['portrait',1080,1620]]){
    if(process.argv[2] && name!==process.argv[2])continue
    const clips=[]
    for(const [skin,coin,variant,sequence] of [
      // The game ships one look (STYLE_CHOICE in src/lib/skins.ts); record what players see.
      ['wood','classic','nine',[2,8,9,8,2,3,8,15,3,2,15]],
      ['wood','classic','twelve',[0,1,8,3,16,3,6,4,7,5,8]],
      ['wood','classic','three',[0,2,3,4,6]]
    ]){
      browser=await launch()
      const size=name==='portrait'?{width:720,height:1080}:{width,height}
      const p=await browser.newPage({viewport:size,recordVideo:{dir:dir+'/takes',size}})
      const game=initialGame(variant)
      if(variant==='nine'){
        game.placed={P1:9,P2:9}
        for(const [owner,points] of [['P1',[0,1,3,7]],['P2',[8,9,10,12]]]){
          points.forEach((id,i)=>{game.board[id]=owner;game.stoneIds[id]=owner+'-'+(i+1)})
        }
      }
      await p.addInitScript(({skin,coin,game})=>{
        localStorage.setItem('sare-bhare.practice','off')
        localStorage.setItem('sare-bhare.local.v2',JSON.stringify({game,names:{P1:'Mira',P2:'Arjun'},started:true}))
        localStorage.setItem('sare-bhare.style.v1',skin)
        localStorage.setItem('sare-bhare.coins.v1',coin)
      },{skin,coin,game})
      await p.goto(base)
      await p.locator('.terrain-scene[data-pieces-ready=true]').waitFor({timeout:8000})
      const tap=i=>p.locator('[data-point="'+i+'"]').click()
      if(variant==='nine')await tap(3)
      await p.waitForTimeout(700)
      const start=Date.now()
      for(const i of sequence){
        const filled=await p.locator('[data-point="'+i+'"]').evaluate(el=>el.classList.contains('occupied')&&!el.classList.contains('capture-target'))
        await tap(i)
        await p.waitForTimeout(variant==='three'?910:filled?265:480)
      }
      await p.waitForTimeout(Math.max(700,6200-(Date.now()-start)))
      const raw=await p.video().path()
      await p.close()
      await browser.close()
      const file=dir+'/takes/'+name+'-'+skin+'-'+variant+'.mp4'
      const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',raw]))
      if(!(duration>5.9))throw Error('Incomplete capture '+raw)
      ff('-ss',String(duration-5.8),'-i',raw,'-t','5.72','-vf','scale='+width+':'+height+':flags=lanczos','-an','-r','25','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','veryfast',file)
      clips.push(file)
      console.log(name,skin,duration)
    }
    const inputs=clips.flatMap(file=>['-i',file])
    ff('-loop','1','-t','0.72','-i',dir+'/'+name+'.jpg',...inputs,
      '-filter_complex','[0:v]scale='+width+':'+height+',setsar=1,format=yuv420p[intro];[intro][1:v][2:v][3:v]concat=n=4:v=1:a=0[out]',
      '-map','[out]','-an','-r','25','-c:v','libx264','-crf','18','-preset','veryfast','-movflags','+faststart',dir+'/'+name+'.mp4')
  }
}finally{await browser?.close()}
