import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Collection } from './collections'
import { emblems } from './emblems'

const tau = Math.PI * 2
function surface(size:number, span:number) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d')!
  c.translate(size/2,size/2)
  c.scale(size/span,size/span)
  c.lineCap=c.lineJoin='round'
  const texture=new CanvasTexture(canvas)
  texture.colorSpace=SRGBColorSpace
  return {c,texture}
}

export function socketTexture(set:Collection) {
  const {c,texture}=surface(128,28)
  const g=c.createRadialGradient(0,3,0,0,0,14)
  g.addColorStop(0,set.pad)
  g.addColorStop(1,set.edge)
  c.fillStyle=g
  c.fillRect(-14,-14,28,28)
  c.fillStyle=set.accent+'ad'
  c.fill(new Path2D(emblems[set.id]),'evenodd')
  return texture
}

// Paint directly in world units so the pattern sits between the rails on every device.
export function boardTexture(set:Collection, stones:number, random:()=>number) {
  const {c,texture}=surface(1024,112)
  const {id,ground,edge,accent,ornament,path,pad}=set
  const shade=c.createRadialGradient(-6,-9,3,0,0,75)
  shade.addColorStop(0,ground)
  shade.addColorStop(.55,ground)
  shade.addColorStop(1,edge)
  c.fillStyle=shade
  c.fillRect(-56,-56,112,112)

  function at(x:number,y:number,angle:number,draw:()=>void) {
    c.save(); c.translate(x,y); c.rotate(angle); draw(); c.restore()
  }
  function radial(n:number,draw:(i:number)=>void) {
    for(let i=0;i<n;i++) at(0,0,i*tau/n,()=>draw(i))
  }
  function scatter(n:number,draw:(i:number)=>void) {
    for(let i=0;i<n;i++) at(random()*108-54,random()*108-54,0,()=>draw(i))
  }
  function shape(d:string,fill:string,stroke='',width=.2) {
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
  }
  function dot(x:number,y:number,r:number,color:string,ry=r) {
    c.beginPath(); c.ellipse(x,y,r,ry,0,0,tau); c.fillStyle=color; c.fill()
  }
  function ring(r:number,color:string,w=.18,ry=r) {
    c.beginPath(); c.ellipse(0,0,r,ry,0,0,tau); c.strokeStyle=color; c.lineWidth=w; c.stroke()
  }
  function flower() {
    radial(8,()=>{
      shape('M0 0Q-2 -2 0 -5Q2 -2 0 0',ornament+'92',accent+'a0',.15)
      dot(0,-5.6,.25,accent)
    })
    dot(0,0,1.4,edge);dot(0,0,.85,accent)
  }
  function corners(draw:()=>void) {
    if(stones===3) for(const x of [-1,1]) for(const y of [-1,1]) at(x*20,y*37,0,draw)
  }
  function stars(){
    scatter(400,()=>dot(0,0,.05+random()*.18,accent+'99'))
    scatter(34,()=>shape('M0-1.2L.2-.2L1 0L.2.2L0 1.2L-.2.2L-1 0L-.2-.2Z','#ffffff99'))
  }
  switch(id) {
    case 'diwali':
    case 'agra':
      for(let y=-60;y<=60;y+=12) for(let x=-60;x<=60;x+=12)
        at(x+(y%24?6:0),y,0,()=>{
          c.globalAlpha=.26
          if(id==='diwali') flower()
          else shape('M-5 6V0Q-5-3 0-6Q5-3 5 0V6Z','#ffffff55',edge,.35)
        })
      corners(flower)
      break
    case 'corsair':
    case 'rain':
    case 'reef':
      for(let y=-55;y<56;y+=3) for(let x=-60;x<58;x+=10)
        at(x+((y+55)%6?5:0),y,0,()=>shape('M-5 0 Q0-5 5 0 M-3.5 0 Q0-3 3.5 0','',path+'29'))
      if(id==='corsair') {
        c.setLineDash([1,.9])
        shape('M-55 28C-8 39-31-56 17-38S5 60 55 25','',accent+'90',.5)
        c.setLineDash([])
        corners(()=>radial(4,()=>shape('M0-6L2 0L0 6Z',accent+'88',edge)))
      } else if(id==='reef') {
        scatter(80,()=>ring(random()*1.2,path+'55'))
        corners(()=>radial(7,()=>shape('M0 0Q-2-3 0-5 M0-2L2-4','',ornament+'af',.72)))
      } else {
        scatter(70,()=>ring(1+random()*4,accent+'3d',.18,.8))
        corners(()=>{shape('M0 0L5-1A5 4 0 1 1 3-3Z',ornament+'c0');c.scale(.48,.48);flower()})
      }
      break
    case 'orbit':
    case 'sorcery':
    case 'haunt':
    case 'fjord':
      stars()
      if(id==='orbit'){
        for(let i=16;i<80;i+=10) at(0,0,-.67,()=>ring(i,ornament+'62',.24,i*.55))
        corners(()=>at(0,0,-.38,()=>{
          dot(0,0,4,ornament); dot(-1,-1,2.8,accent+'55'); ring(6.2,accent,.5,1.4)
        }))
      } else if(id==='sorcery'){
        for(const r of [23,24,38,39,51])ring(r,ornament+'60')
        radial(32,()=>shape('M-1-24L0-27L1-24L0-21Z',ornament+'45',ornament+'a0'))
        corners(()=>shape('M0-6L3 0L0 6L-3 0Z M0-6V6M-3 0H3',ornament+'8c',accent+'dc'))
      } else if(id==='haunt'){
        radial(4,()=>at(-45,-45,0,()=>{
          for(let i=0;i<6;i++)at(0,0,i*Math.PI/10,()=>{
            shape('M0 0H30','',ornament+'68')
            for(let k=5;k<30;k+=5)shape('M'+k+' 0 q-'+k*.22+' '+k*.13+' -'+k*.05+' '+k*.31,'',ornament+'68')
          })
        }))
        corners(()=>{dot(0,0,4,accent);dot(1.6,-.7,3.7,ground)})
      } else {
        for(let i=0;i<44;i++)at(0,i*.85-40,0,()=>shape('M-55 30Q-18-38 3 3T55-13','',ornament+'38',.7))
        corners(()=>shape('M-5 4L-1 -5L4 4ZM-1-5L0 4H4',accent+'77',accent+'af'))
      }
      break
    case 'winter':
    case 'frost':
      scatter(320,()=>dot(0,0,random()*.42,'#ffffff85'))
      scatter(42,()=>radial(6,()=>shape('M0 0V4 M-1 2L0 3L1 2','','#ffffff46')))
      corners(()=>{
        if(id==='frost')radial(6,()=>shape('M0 0V6M-1.6 3L0 4.6L1.6 3','',accent+'ac',.48))
        else shape('M0-6L-3-1H-2L-4 2H-3L-5 5H5L3 2H4L2-1H3Z','#2d9766',accent+'bc',.4)
      })
      break
    case 'sugar':
      scatter(420,i=>at(0,0,random()*tau,()=>shape('M0 0H1.4','',[ornament,accent,pad][i%3]+'99',.64)))
      corners(()=>{dot(0,0,4.8,accent);radial(7,()=>shape('M0 0Q-3-2 0-4.8L2-4.35Q-1-2 0 0',pad+'ad'))})
      break
    case 'nile':
      radial(4,()=>at(0,-37,0,()=>{
        for(let x=-36;x<=36;x+=12)at(x,0,0,()=>shape('M0-5L6 5H-6ZM0-5V5H6',edge+'6a',accent+'88'))
      }))
      for(let r=8;r<50;r+=4)ring(r,accent+'3a')
      break
    case 'regal':
      for(let i=-90;i<90;i+=10) at(i,0,.69,()=>{
        for(let k=0;k<48;k++)at(random()*2,0,0,()=>shape('M0-80Q-8-51 1-31T0 1T4 40T0 85','',k===0?accent+'79':ornament+'10',.26))
      })
      break
    case 'fort':
    case 'neon':
    case 'loom':
      for(let y=-55;y<55;y+=5)for(let x=-58;x<58;x+=id==='fort'?10:5){
        c.fillStyle=(random()>.5?ornament:edge)+(random()>.75?'57':'28')
        c.fillRect(x+(id==='fort'&&y%10?5:0),y,id==='fort'?9.6:4.6,4.6)
      }
      if(id==='loom'){
        c.setLineDash([.8,.5])
        for(let r=7;r<=50;r+=5){c.strokeStyle=accent+'72';c.lineWidth=.23;c.strokeRect(-r,-r,2*r,2*r)}
        c.setLineDash([]);corners(flower)
      }
      break
    case 'fair':
      radial(32,()=>shape('M0 0L-4 80H4Z',accent+'1c'))
      radial(4,()=>{for(let i=-5;i<=5;i++)at(i*7,-37-i*i*.16,-i*.05,()=>shape('M-3 0H3L0 5Z',i%2?ornament:accent,edge))})
      break
    case 'oval':
      for(let x=-55;x<55;x+=14){c.fillStyle=ornament+'29';c.fillRect(x,-56,7,112)}
      for(const r of [25,40,41])ring(r,accent+'6c',.26,r*1.12)
      corners(()=>shape('M-2-4V4 M0-4V4 M2-4V4 M-2-4H2','',accent+'92',.62))
      break
    case 'lanterns':
      scatter(72,()=>shape('M-5 1Q-6-2-3-1Q0-6 2-1Q4-2 5 1H-5','',accent+'46',.28))
      corners(()=>{dot(0,0,4.2,ornament);ring(2,accent,.35,4);shape('M-2-4H2M-2 4H2M0 4V6','',accent,.7)})
  }

  // Inset trim and gold pins run outside the last playable square.
  c.strokeStyle=edge; c.lineWidth=6; c.strokeRect(-53,-53,106,106)
  for(const r of [49.7,50.4,53.5]) {c.strokeStyle=accent+'ad'; c.lineWidth=.18;c.strokeRect(-r,-r,r*2,r*2)}
  radial(4,()=>{for(let x=-48;x<=48;x+=4)at(x,-52,0,()=>shape('M-1 0L0-1L1 0L0 1Z',x%8?ornament:accent))})

  if(stones!==3){
    c.scale(stones===6?1.45:1,stones===6?1.45:1)
    dot(0,0,9.6,edge)
    radial(16,()=>shape('M-1.65-7L0-10L1.65-7',ornament+'bb',accent+'ab'))
    dot(0,0,7.6,pad); ring(7.4,accent,.36);ring(6.7,accent+'90')

  }
  return texture
}
