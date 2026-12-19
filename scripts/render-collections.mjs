// Run against the local Vite dev server. Render the same meshes players see.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { initialGame } from '../shared/game.ts'
import { COLLECTIONS } from '../src/lib/collections.ts'

const base=process.env.GAME_URL || 'http://127.0.0.1:5173/sare-bhare/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
const save=(path,url)=>writeFile('public/'+path+'.webp',Buffer.from(url.split(',')[1],'base64'))
try {
  const page=await browser.newPage({viewport:{width:1100,height:850},reducedMotion:'reduce'})
  page.on('pageerror',error=>console.error(error))
  await page.goto(base)
  const sets=COLLECTIONS.filter(set=>process.argv.length===2 || process.argv.slice(2).includes(set.id))
  const previews=await page.evaluate(async sets=>{
    const source=new URL('src/lib/PieceModels.ts',location.href)
    const {PieceFactory}=await import(source.href)
    const code=await (await fetch(source)).text()
    const T=await import(code.match(/from ["']([^"']*\/three\.js[^"']*)["']/)[1])
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    renderer.setSize(480,270)
    const camera=new T.OrthographicCamera(-8,8,4.5,-4.5,.1,100)
    camera.position.set(0,11,23)
    camera.lookAt(0,3,0)
    const scene=new T.Scene()
    scene.add(new T.HemisphereLight('#fffcff','#866d82',1.65))
    const key=new T.DirectionalLight('#fff5de',2.7)
    key.position.set(-5,10,8)
    const rim=new T.DirectionalLight('#accfff',3.8)
    rim.position.set(4,6,-6)
    scene.add(key,rim)
    const factory=new PieceFactory()
    const result=sets.map(({coin})=>{
      const models=['#fff3d0','#c40d41'].map((color,i)=>{
        const model=factory.create(coin,color)
        model.root.position.x=i?3.75:-3.75
        model.root.rotation.y=i?-.33:.33
        model.shadow.visible=false
        scene.add(model.root)
        return model
      })
      renderer.render(scene,camera)
      const url=renderer.domElement.toDataURL('image/webp',.94)
      for(const model of models){
        scene.remove(model.root)
        model.materials.forEach(m=>m.dispose())
      }
      return url
    })
    factory.dispose()
    renderer.dispose()
    return result
  },sets)
  for(const [i,set] of sets.entries())await save('pieces-3d/'+set.coin,previews[i])
  await page.evaluate(game=>{
    localStorage.setItem('sare-bhare.guest.v1',JSON.stringify({name:'Guest'}))
    localStorage.setItem('sare-bhare.local.v2',JSON.stringify({game,names:{P1:'One',P2:'Two'},started:true}))
  },initialGame())
  for(const set of sets){
    await page.evaluate(id=>localStorage.setItem('sare-bhare.style.v1',id),set.id)
    await page.reload()
    await page.addStyleTag({content:'.point,.coordinate{visibility:hidden!important}.app .match-page .board-shell{width:420px!important;height:420px!important;padding:30px!important}'})
    const target=page.locator('.terrain-scene[data-ready=true][data-scene="'+set.id+'"] canvas')
    const png=await target.screenshot({animations:'disabled',timeout:10000})
    const webp=await page.evaluate(async data=>{
      const image=new Image()
      image.src='data:image/png;base64,'+data
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=384
      canvas.getContext('2d').drawImage(image,0,0,384,384)
      return canvas.toDataURL('image/webp',.9)
    },png.toString('base64'))
    await save('themes-3d/'+set.id,webp)
    console.log(set.name)
  }
} finally { await browser.close() }
