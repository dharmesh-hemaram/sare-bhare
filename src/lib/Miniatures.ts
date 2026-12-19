import * as T from 'three'
import type { Collection } from './collections'

type Finish = T.MeshStandardMaterial
type Parts = {
  body:T.Group; primary:Finish; wings:T.Group[]
  material:(value:string, metal?:number)=>Finish
  geometry:(key:string, make:()=>T.BufferGeometry)=>T.BufferGeometry
}

/** The plinth stays horizontal. The miniature pivots about its centre of mass. */
export function miniature(kind:Collection['coin'], {body,primary,wings,material,geometry}:Parts) {
  const ivory=material('#fff2ce'), ink=material('#111833'), gold=material('#f0a536',.38)
  const teal=material('#00b5bf',.18), red=material('#e33828'), amber=material('#ff9114')
  const glow=material('#ffdd76')
  glow.emissive.set('#ff9d15'); glow.emissiveIntensity=.65
  const group=new T.Group()
  group.position.y=-2.4
  body.add(group)
  const sphere=geometry('orb',()=>new T.SphereGeometry(1,18,12))
  const block=geometry('block',()=>new T.BoxGeometry(1,1,1))
  const gem=geometry('gem',()=>new T.OctahedronGeometry(1))
  const barrel=geometry('barrel',()=>new T.CylinderGeometry(1,1,1,24))
  const spike=geometry('spike',()=>new T.ConeGeometry(1,1,12))
  const hoop=geometry('hoop',()=>new T.TorusGeometry(1,.1,6,28))
  function form(g:T.BufferGeometry,m:Finish,x:number,y:number,z:number,w:number,h=w,d=w,parent=group) {
    const mesh=new T.Mesh(g,m)
    mesh.position.set(x,y,z); mesh.scale.set(w,h,d)
    mesh.receiveShadow=true; parent.add(mesh)
    return mesh
  }
  function ring(m:Finish,y:number,r:number) { form(hoop,m,0,y,0,r,r,r).rotation.x=-Math.PI/2 }
  function joint(x:number,y:number,z:number) {
    const part=new T.Group()
    part.position.set(x,y,z)
    group.add(part); wings.push(part)
    return part
  }
  const sides=[-1,1]
  function face(y:number,z:number,r:number,mask:Finish=ink,eye:Finish=glow) {
    const visor=form(sphere,mask,0,y,z,r,.55*r,.4*r)
    visor.rotation.x=-.65
    for(const s of sides) {
      form(sphere,eye,s*r*.44,y+r*.23,z+r*.27,r*.15,r*.18,r*.13)
    }
  }
  function radial(n:number,draw:(x:number,z:number,a:number,i:number)=>void) {
    for(let i=0;i<n;i++){ const a=i*2*Math.PI/n; draw(Math.sin(a),Math.cos(a),a,i) }
  }
  // A bright enamel stripe remains visible underneath the sculpture on either side.
  const enamel=form(barrel,primary,0,.52,0,2.44,.25,2.44)
  const trim=form(hoop,gold,0,.65,0,2.21)
  trim.rotation.x=-Math.PI/2
  // Keep the pedestal level even when the ornament is mounted at a tilt.
  if(kind==='sweet'||kind==='cricket'||kind==='hammer') {
    const tilt=kind==='hammer'?-.29:-.44
    for(const part of [enamel,trim])body.attach(part)
    group.rotation.z=tilt
    group.position.x=Math.sin(tilt)*2.35
    group.position.y+=2.35*(1-Math.cos(tilt))
  }
  switch(kind) {
    case 'diya':
      form(sphere,primary,0,1.18,0,2.15,.94,1.82)
      form(sphere,gold,0,1.72,0,2.12,.39,1.86)
      form(sphere,ink,0,1.93,0,1.8,.24,1.58)
      for (const s of sides) form(sphere,primary,1.9*s,1.8,0,.54,.32,.65)
      form(sphere,amber,0,3,0,.92,1.37,.86)
      form(spike,amber,.25,4.14,0,.76,1.94,.72).rotation.z=-.3
      form(sphere,glow,0,3.31,.55,.54,1,.52)
      break
    case 'boat': {
      // Fold a diamond keel around a central peak. Each facet has its own normal.
      const left=[-2.92,2.68,0], right=[2.92,2.68,0], peak=[0,4.22,0]
      for (const side of sides) {
        const fold=[0,1.78,1.46*side], foot=[0,.59,.53*side]
        const facet=(key:string,m:Finish,a:number[],b:number[],c:number[])=>{
          const face=geometry('fold-'+key+side,()=>{
            const buffer=new T.BufferGeometry()
            buffer.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c],3))
            buffer.computeVertexNormals()
            return buffer
          })
          m.side=T.DoubleSide
          form(face,m,0,0,0,1)
        }
        facet('peak',primary,[-1.5,2,0],peak,fold)
        facet('sail',ivory,[1.5,2,0],peak,fold)
        facet('bow',primary,left,foot,fold)
        facet('stern',primary,right,fold,foot)
        facet('inside',teal,left,fold,[-1.5,2,0])
        facet('back',teal,right,fold,[1.5,2,0])
      }
      break
    }
    case 'ship': {
      form(gem,primary,0,1.45,0,2.83,1.05,1.44)
      form(gem,gold,0,1.67,0,2.91,.46,1.55)
      form(block,gold,0,2.9,0,.15,3.5,.16)
      for(const s of sides) {
        const sail=geometry('sail'+s,()=>{
          const shape=new T.Shape()
          shape.moveTo(0,0);shape.lineTo(s*1.95,0)
          shape.quadraticCurveTo(s*.65,1.08,0,2.46)
          return new T.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:false})
        })
        form(sail,s===1?primary:ivory,s*.12,2,.22,1,s===1?.84:1,1).rotation.x=-.34
      }
      form(block,red,.57,4.78,-.08,1.19,.54,.13)
      for(const i of [-1,0,1]) form(sphere,ink,i*.74,1.79,1.05,.2)
      break
    }
    case 'rocket':
      form(sphere,primary,0,2.88,0,1.34,2.22,1.34)
      form(spike,gold,0,4.95,0,1.12,1.88,1.12)
      for(const s of sides) form(gem,primary,1.35*s,1.84,0,.72,1.38,.7).rotation.z=s*.32
      form(sphere,gold,0,3.29,1.17,.83,.84,.31)
      form(sphere,teal,0,3.34,1.32,.64,.65,.32)
      form(sphere,ivory,-.22,3.61,1.53,.16)
      ring(ink,1.4,1.04)
      group.rotation.x=-.35
      group.position.z=.88
      break
    case 'dragon':
      form(sphere,primary,0,1.69,0,1.4,1.24,1.3)
      form(sphere,primary,0,3.36,0,1.68,1.41,1.36)
      form(sphere,primary,0,3,1.33,1.2,.75,.94)
      for(const s of sides) {
        form(spike,gold,1.18*s,4.53,-.38,.5,1.95,.5).rotation.z=-s*.43
        form(sphere,ink,s*.78,3.97,.91,.45,.37,.4)
        form(sphere,glow,s*.78,4.11,1.12,.2,.21,.21)
        form(sphere,ink,s*.48,3.36,2,.16)
        const wing=joint(1.15*s,2.14,-.39)
        form(gem,primary,.66*s,.61,-.4,.82,1.66,.54,wing).rotation.z=-s*.56
        form(gem,gold,1.06*s,.66,-.27,.27,1.13,.24,wing).rotation.z=-s*.54
      }
      form(gem,teal,0,4.59,.54,.44,.47,.41)
      break
    case 'penguin':
    case 'snowman': {
      const snow=kind==='snowman'
      form(sphere,snow?ivory:primary,0,1.95,0,1.63,1.59,1.42)
      form(sphere,ivory,0,1.98,.74,1.26,1.27,.86)
      form(sphere,snow?ivory:ink,0,3.67,0,1.52,1.42,1.45)
      ring(primary,2.87,1.42)
      for(const s of sides) {
        if(!snow) form(sphere,ivory,s*.49,3.83,.93,.78,1,.61)
        form(sphere,ink,s*.55,4.2,1.39,.2)
        form(sphere,snow?ink:amber,s*.8,.82,1,.64,.29,.82)
        form(sphere,primary,0,-.58,0,.43,1.1,.54,joint(s*1.59,2.72,0)).rotation.z=s*.44
      }
      form(spike,amber,0,3.79,1.79,.45,1,.44).rotation.x=1.06
      if(snow) {
        form(barrel,ink,0,4.77,-.45,1.69,.24,1.69)
        form(barrel,primary,0,5.21,-.45,1.11,.86,1.11)
        form(barrel,gold,0,5,-.45,1.13,.19,1.13)
      } else {
        form(sphere,primary,0,4.56,-.6,1.44,.8,1.15)
        form(sphere,gold,0,5.35,-.82,.45)
      }
      break
    }
    case 'octopus':
      form(sphere,primary,0,2.95,0,1.92,1.89,1.82)
      radial(8,(x,z,a,i)=>{
        const arm=joint(1.3*x,1.6,1.3*z)
        form(sphere,primary,x*.45,-.18,z*.45,.65,.62,1.03,arm).rotation.y=a
        form(sphere,i%2?gold:teal,x*.96,.19,z*.96,.25,.19,.25,arm)
      })
      for(const s of sides) {
        form(sphere,ivory,s*.77,3.59,1.43,.48)
        form(sphere,ink,s*.77,3.78,1.68,.29)
      }
      form(hoop,gold,0,2.95,1.79,.34,.34,.67).rotation.x=-.42
      break
    case 'sweet':
    case 'cricket': {
      const ball=kind==='cricket'
      form(sphere,primary,0,2.36,0,1.85)
      for(const sign of sides) {
        form(hoop,ball?ivory:gold,sign*.28,2.36,0,1.73,1.73,.67).rotation.y=1.57
        if(!ball) form(spike,primary,sign*2.04,2.36,0,1.2,1.65,1.22).rotation.z=sign*1.57
      }
      if(ball) radial(14,(x,z)=>form(block,gold,0,2.36+x*1.85,z*1.85,.35,.105,.105))
      else form(gem,teal,0,3.63,1.34,.56,.35,.52)
      break
    }
    case 'mummy':
    case 'visor':
    case 'ninja':
    case 'viking': {
      const wrapped=kind==='mummy', horned=kind==='viking'
      form(sphere,primary,0,1.61,0,1.57,1.28,1.25)
      form(sphere,wrapped?ivory:primary,0,3.37,0,1.78,1.79,1.72)
      if(wrapped) for(let i=0;i<4;i++){
        const band=form(hoop,i===2?gold:primary,0,2.59+i*.67,0,1.54,1.54,2.36)
        band.rotation.set(1.58,0,i%2?.18:-.22)
        band.rotation.y=i%2?.2:-.18
      }
      if(kind==='ninja') {
        form(spike,primary,0,4.87,-.52,2.49,1.54,2.37).rotation.x=-.26
        form(sphere,gold,0,5.67,-.68,.33)
      }
      if(horned) {
        for(const s of sides) {
          form(gem,ivory,s*1.89,4,-.24,.66,1.12,.57).rotation.z=s*.85
          form(spike,ivory,s*2.41,4.93,-.34,.51,1.72,.49).rotation.z=-s*.21
        }
        ring(gold,3.86,1.66)
        form(block,gold,0,4.4,0,.31,.58,2.45)
      }
      if(kind==='visor') {
        for(const s of sides) form(gem,gold,s*1.5,3.84,.22,.56,1.31,.52).rotation.z=-s*.42
        form(gem,teal,0,4.98,0,.42,.34,.8)
      }
      face(3.82,1.39,1.56,ink,kind==='visor'?teal:glow)
      break
    }
    case 'crown':
      form(barrel,primary,0,1.85,0,1.87,2.3,1.87)
      ring(gold,1.19,1.95); ring(gold,2.85,1.97)
      radial(7,(x,z,a,i)=>{
        form(gem,i%2?red:teal,x*1.88,2,z*1.88,.29,.45,.29).rotation.y=a
        form(spike,gold,x*1.67,3.6,z*1.67,.87,2.16,.87)
        form(sphere,primary,x*1.67,4.65,z*1.67,.3)
      })
      form(sphere,primary,0,2.95,0,1.51,1.27,1.51)
      form(gem,gold,0,4.34,0,.54,.74,.54)
      break
    case 'lotus':
      radial(10,(x,z,a,i)=>{
        const petal=joint(.7*x,1.12,.7*z)
        const outer=form(gem,primary,.84*x,.77,.84*z,.82,1.55,.46,petal)
        outer.rotation.order='YXZ';outer.rotation.set(.72,a,0)
        if(i%2) {
          const inner=form(gem,gold,x*.81,2.1,z*.81,.71,1.44,.4)
          inner.rotation.order='YXZ';inner.rotation.set(.27,a,0)
        }
      })
      form(sphere,amber,0,2.85,0,.87)
      break
    case 'hammer':
      form(barrel,gold,0,2,0,.39,3.24,.39)
      for(let i=0;i<3;i++)ring(ink,1.32+i*.5,.44)
      form(block,primary,0,3.9,0,3.62,2.05,1.94)
      for(const s of sides)form(block,gold,s*1.74,3.9,0,.45,2.22,2.1)
      form(gem,teal,0,4.98,0,.77,.28,.8)
      form(gem,gold,0,3.91,1,.63,.8,.21)
      break
    case 'pumpkin':
      radial(9,(x,z)=>form(sphere,primary,x*1.04,2.11,z*1.04,1.1,1.67,1.1))
      form(barrel,teal,0,3.99,0,.33,1.19,.34).rotation.z=-.26
      for(const s of sides) {
        form(sphere,teal,s*.56,3.91,0,.72,.15,.39).rotation.z=s*.35
        form(gem,ink,s*.78,2.87,1.7,.57,.47,.28).rotation.z=s*.4
        form(gem,glow,s*.78,2.99,1.84,.26,.18,.18)
      }
      form(sphere,ink,0,2.08,2,.7,.23,.21)
      break
    case 'balloon':
    case 'lantern': {
      const silk=kind==='lantern'
      form(barrel,gold,0,1.17,0,.78,1,.78)
      radial(8,(x,z,a,i)=>{
        form(sphere,i%2?primary:silk?gold:ivory,x*.97,3.47,z*.97,.74,silk?1.6:1.98,1.11).rotation.y=a
      })
      if(silk) {
        ring(gold,4.88,1.4);ring(gold,2.1,1.42)
        form(barrel,ink,0,5.08,0,.92,.36,.92)
        form(sphere,glow,0,5.42,0,.38)
      } else {
        form(sphere,primary,0,4.76,0,1.36,.78,1.36)
        for(const s of sides) form(block,ink,s*.84,1.79,0,.09,1.6,.09).rotation.z=-s*.36
      }
      break
    }
  }
}
