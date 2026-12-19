// Render original storefront artwork using the same miniature models as the game.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
const out='dist-ssr/store'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage()
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5173/sare-bhare/')
  const pair=await page.evaluate(async()=>{
    const source=new URL('src/lib/PieceModels.ts',location.href)
    const {PieceFactory}=await import(source.href)
    const code=await (await fetch(source)).text()
    const T=await import(code.match(/from ["']([^"']*\/three\.js[^"']*)["']/)[1])
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    renderer.setSize(2000,1250)
    const camera=new T.OrthographicCamera(-8,8,5,-5,.1,100)
    camera.position.set(0,9,23);camera.lookAt(0,3,0)
    const scene=new T.Scene()
    scene.add(new T.HemisphereLight('#fff9fe','#95789e',1.42))
    for(const [x,y,z,color,power] of [[-6,10,6,'#ffedc4',2.8],[3,6,-6,'#8adcff',4.6],[0,2,8,'#fffaff',.56]]){
      const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l)
    }
    const factory=new PieceFactory()
    for(const side of [-1,1]){
      const model=factory.create('dragon',side===1?'#da1746':'#fff4ce')
      model.root.position.x=side*3.67
      model.root.rotation.y=-side*.53
      model.shadow.visible=false
      scene.add(model.root)
    }
    renderer.render(scene,camera)
    return renderer.domElement.toDataURL()
  })
  for(const [name,width,height] of [['landscape',1920,1080],['portrait',800,1200],['square',800,800]]){
    await page.setViewportSize({width,height})
    await page.setContent('<body style="margin:0"><canvas></canvas></body>')
    await page.evaluate(async src=>{
      const img=new Image();img.src=src;await img.decode()
      const canvas=document.querySelector('canvas')
      const w=canvas.width=innerWidth,h=canvas.height=innerHeight,c=canvas.getContext('2d')
      const wide=w>h, tall=w<h, size=wide?w*.587:w*1.03
      const x=wide?w*.695:w*.5,y=wide?h*.522:tall?h*.634:h*.61
      const g=c.createRadialGradient(x,y,0,x,y,w*.84)
      g.addColorStop(0,'#a15cfc');g.addColorStop(.44,'#4a238e');g.addColorStop(1,'#100c38')
      c.fillStyle=g;c.fillRect(0,0,w,h)
      for(let i=0;i<175;i++){
        c.fillStyle=i%3?'#ebc0ff66':'#ffd780ae'
        const px=(i*.618033%1)*w,py=(i*i*.121531%1)*h
        c.beginPath();c.arc(px,py,1+i%5*.5,0,7);c.fill()
      }
      c.save();c.translate(x,y+size*.196);c.scale(size/1000,size/1750);c.rotate(-.19)
      c.fillStyle='#24114d';c.fillRect(-1450,-520,2900,1600)
      for(const r of [330,540,750]){
        c.strokeStyle='#f8bf61';c.lineWidth=16;c.strokeRect(-r,-r,r*2,r*2)
        for(const sign of [-1,1])for(const i of [-r,0,r])for(const [a,b] of [[sign*r,i],[i,sign*r]]){
          c.beginPath();c.arc(a,b,46,0,7);c.fillStyle='#5f2c88';c.fill();c.stroke()
        }
      }
      c.restore()
      c.shadowColor='#11022c';c.shadowBlur=size*.032;c.shadowOffsetY=size*.025
      c.drawImage(img,x-size/2,y-size*.3125,size,size*.625)
      const fs=wide?w*.134:tall?w*.19:w*.163
      c.font='bold '+fs+'px Georgia';c.textAlign='center';c.textBaseline='middle'
      const labels=wide||tall?['Sare','Bhare']:['Sare Bhare']
      labels.forEach((word,i)=>{
        const tx=wide?w*.224:w*.5,ty=(wide?h*.394:tall?h*.152:h*.177)+i*fs*.93
        c.shadowOffsetY=fs*.056;c.shadowBlur=fs*.074;c.lineJoin='round'
        c.strokeStyle='#36144d';c.lineWidth=fs*.079;c.strokeText(word,tx,ty)
        const gradient=c.createLinearGradient(0,ty-fs*.4,0,ty+fs*.39)
        gradient.addColorStop(0,'#fffef1');gradient.addColorStop(.46,'#ffeca6');gradient.addColorStop(1,'#ffae2f')
        c.fillStyle=gradient;c.fillText(word,tx,ty)
      })
    },pair)
    await page.screenshot({path:out+'/'+name+'.jpg',quality:96})
  }
}finally{await browser.close()}
