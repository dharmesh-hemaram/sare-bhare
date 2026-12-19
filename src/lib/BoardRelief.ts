import * as T from 'three'
import type { Collection } from './collections'

// Local coordinates are centred on a plinth. Batch repeated forms by geometry
// and finish, including the four smaller sculptures along the outside rails.
export function boardRelief(set:Collection,stones:number,scene:T.Scene,geometries:T.BufferGeometry[],materials:T.Material[]) {
  const metal=new T.MeshStandardMaterial({metalness:.44,roughness:.29})
  const enamel=new T.MeshStandardMaterial({roughness:.45})
  const light=new T.MeshBasicMaterial({toneMapped:false})
  materials.push(metal,enamel,light)
  const types={
    orb:new T.SphereGeometry(1,18,12),
    block:new T.BoxGeometry(2,2,2),
    disk:new T.CylinderGeometry(1,1,2,32),
    cone:new T.ConeGeometry(1,2,16),
    pyramid:new T.ConeGeometry(1,2,4),
    gem:new T.OctahedronGeometry(1),
    stone:new T.DodecahedronGeometry(1),
    ring:new T.TorusGeometry(1,.09,8,32),
  }
  geometries.push(...Object.values(types))
  const {accent,ornament,edge,pad,path,id}=set
  const gold='#ffb541',snow='#edfbff',leaf='#27a368',hot='#ff5943'
  const batches=new Map<string,{shape:T.BufferGeometry,finish:T.Material,items:{matrix:T.Matrix4,color:T.Color}[]}>()
  const anchor=new T.Object3D(),part=new T.Object3D()
  function add(type:keyof typeof types,color:string,x:number,y:number,z:number,w:number,h=w,d=w,rz=0,rx=0,ry=0,finish:T.Material=color===gold?metal:enamel) {
    part.position.set(x,y,z)
    part.scale.set(w,h,d)
    part.rotation.set(rx,ry,rz,'YXZ')
    part.updateMatrix()
    const key=type+finish.id
    if(!batches.has(key))batches.set(key,{shape:types[type],finish,items:[]})
    batches.get(key)!.items.push({matrix:new T.Matrix4().multiplyMatrices(anchor.matrix,part.matrix),color:new T.Color(color)})
  }
  function band(color:string,y:number,r:number) {add('ring',color,0,y,0,r,r,r,0,Math.PI/2)}
  function around(n:number,draw:(x:number,z:number,a:number,i:number)=>void){
    for(let i=0;i<n;i++){const a=i*2*Math.PI/n;draw(Math.sin(a),Math.cos(a),a,i)}
  }
  function flower(){
    around(10,(x,z,a,i)=>{
      add('orb',i%2?ornament:'#ff97a4',2.36*x,1.3,2.36*z,1,.64,2.14,0,-.36,a)
      add('orb','#ffdfac',1.32*x,2.02,1.32*z,.56,.55,1.27,0,-.65,a)
    })
    add('orb',gold,0,2.75,0,1.28)
  }
  function sculpture(small:boolean){
    switch(id){
      case 'diwali':
        // A lotus bud on rangoli petals. Not a diya: this set's pieces are diyas,
        // and a lit lamp in the board's centre read as a stone already in play.
        flower()
        around(6,(x,z,a,i)=>add('orb',i%2?'#ffb3bd':ornament,.62*x,3.15,.62*z,.62,1.55,.46,0,.32,a))
        add('cone',gold,0,4.35,0,.36,.9,.36)
        break
      case 'rain':
        add('orb',leaf,0,.36,0,4.6,.58,4.35)
        flower()
        break
      case 'orbit':
        add('orb',ornament,0,2.85,0,3.32)
        for(const y of [-1.25,.1,1.14])band(y>0?pad:accent,2.85+y,Math.sqrt(10.58-y*y))
        add('ring',path,0,2.95,0,4.95,4.95,4,-.19,1.2,.53)
        add('orb',gold,-3.86,4.9,1,1.03)
        break
      case 'corsair':
        add('orb','#e5ae61',0,.38,0,4.86,.88,4.1)
        for(const s of [-1,1]){
          add('disk','#80452a',s*1.87,2.3,-.4,.47,2.62,.47,-s*.21)
          around(6,(x,z,a)=>add('orb',z>0?leaf:'#7db540',s*2.34+x*1.25,4.81,z*1.3-.4,.61,.36,1.84,0,.38,a))
        }
        add('block','#9e4127',0,1.8,1.69,1.63,.89,1)
        for(const s of [-1,1])add('block',gold,s,1.8,1.69,.23,.98,1.06)
        break
      case 'sorcery':
      case 'frost':
        around(7,(x,z,a,i)=>add('gem',i%2?ornament:path,x*2.55,1.45,z*2.55,1.4,2.98-(i%3)*.43,1.36,0,.46,a))
        add('gem',id==='frost'?snow:'#b872ff',0,3.41,0,2.23,4.72,2.23,0,0,.45)
        break
      case 'winter':
      case 'fjord':
        for(let i=-1;i<=1;i++){
          const x=i*2.44, y=i?0:1.98
          if(id==='winter'){
            for(let j=0;j<3;j++){
              add('cone',j===2?snow:leaf,x,y+j*1.48+.94,Math.abs(i),2.43-j*.47,1.91,2.43-j*.47)
              add('orb',hot,x+.64,y+j*1.48+.5,Math.abs(i)+1.28,.37)
            }
          }else{
            add('pyramid','#477592',x,1.57+y*.5,0,3.4,3.04+y*.5,3.6,0,0,.45)
            add('pyramid',snow,x,3.54+y*.84,0,1.79,1.43,1.84,0,0,.45)
          }
        }
        break
      case 'reef':
        around(8,(x,z,a,i)=>{
          add('orb',i%2?ornament:'#fb9262',x*2.61,1.67,z*2.61,.68,2.52,.74,0,.38,a)
          add('orb',path,x*3.55,3.42,z*3.55,.49)
        })
        add('orb',snow,0,2.45,0,2.01)
        break
      case 'sugar':
        for(let i=0;i<3;i++){
          const y=1+i*1.64,r=3.55-i*.49
          add('disk',[ornament,accent,'#ff5683'][i],0,y,0,r,.84,r)
          band(snow,y,r)
        }
        add('orb',hot,0,5.7,0,1.18)
        add('orb',leaf,.83,6.62,0,1,.35,.57,.42)
        break
      case 'nile':
        for(let i=0;i<7;i++){
          const r=3.62-.49*i
          add('block',i===6?gold:i%2?'#cc7834':accent,0,.47+i*.85,0,r,.48,r,0,0,.32)
        }
        add('pyramid',gold,0,6.28,0,1.06,.93,1.06,0,0,1.1)
        break
      case 'regal':
        band(gold,1.28,3.22);band(gold,2.36,3.22)
        add('orb','#9c184e',0,2.39,0,3.15,2.3,3.15)
        around(7,(x,z,a)=>{add('gem',gold,3.18*x,3,3.18*z,1.23,2.59,.66,0,.12,a);add('orb',ornament,3.26*x,3.51,3.26*z,.47)})
        add('gem',gold,0,5.01,0,1.04,1.37,1.04)
        break
      case 'agra':
        add('block',snow,0,1.33,0,3.18,1.48,2.65)
        add('orb',snow,0,3.35,0,2.4,2.22,2.4)
        add('cone',gold,0,5.82,0,.6,1.45,.6)
        add('orb',pad,0,1.04,2.64,1,1.56,.26)
        for(const x of [-3.5,3.5])for(const z of [-2.6,2.6]){
          add('disk',snow,x,1.99,z,.52,2.18,.52)
          add('cone',gold,x,4.49,z,.72,.88,.72)
        }
        break
      case 'fort':
        add('disk','#787a91',0,1.94,0,3.45,2.1,3.45)
        band(edge,3.55,3.46)
        around(8,(x,z,a)=>add('block','#afb3c9',x*3,4.56,z*3,.72,.77,.55,0,0,a))
        add('disk',gold,0,5.27,0,.14,2.42,.14)
        add('block',hot,1.4,6.78,0,1.38,.74,.12)
        break
      case 'neon':
        for(let x=-2;x<=2;x++)for(let z=-1;z<=1;z++){
          const h=1+((x+3)*(z+3))%5*.52
          add('block',pad,x*1.69,h,z*1.91,.73,h,.81)
          add('block',[accent,ornament,path][(x+z+3)%3],x*1.69,h*2,z*1.91,.73,.22,.81,0,0,0,light)
        }
        break
      case 'haunt':
        add('orb',ornament,0,.76,0,4.35,.73,3.75)
        add('cone',pad,0,3.58,0,3.16,3.84,3.16,-.27)
        band(gold,1.87,2.61)
        add('block',gold,0,1.98,2.6,.85,.72,.23)
        add('gem',edge,0,1.99,2.87,.49,.48,.21)
        break
      case 'loom':
        for(const i of [-1,1]){
          const x=i*1.98
          for(let j=0;j<8;j++)add('disk',j===0||j===7?gold:i>0?ornament:pad,x,.4+j*.67,0,j%7?1.58:1.94,.38,j%7?1.58:1.94)
          add('disk',edge,x,5.54,0,.46,.11,.46)
        }
        break
      case 'fair':
        add('disk',accent,0,1.33,0,3.68,1.44,3.68)
        around(12,(x,z,a,i)=>add('cone',i%2?hot:snow,x*2.14,3.69,z*2.14,1.23,2.49,1.26,0,-.81,a))
        add('orb',gold,0,5.82,0,.64)
        break
      case 'oval':
        for(const x of [-1.62,0,1.62])add('disk',accent,x,2.86,0,.39,3.01,.39)
        add('block',gold,0,5.93,0,2.06,.27,.29)
        add('orb',hot,1.36,1.61,2.05,1.59)
        add('ring',snow,1.36,1.61,2.05,1.52,1.52,1.52,0,0,1.1)
        break
      case 'lanterns':
        around(12,(x,z,a,i)=>add('orb',i%2?hot:ornament,x*2.47,3.26,z*2.47,.89,2.93,1,0,0,a))
        for(const y of [.52,6.03])band(gold,y,1.95)
        add('disk',gold,0,6.15,0,1.46,.35,1.46)
        break
    }
    if(!small) {
      add('disk',edge,0,-.16,0,5.53,.4,5.53)
      band(gold,.29,5.15)
    }
  }
  if(stones!==3){
    anchor.scale.setScalar(stones===6?2.25:1.44)
    anchor.position.z=1.52
    anchor.updateMatrix()
    sculpture(false)
  }
  for(const x of [-1,1])for(const z of [-1,1]){
    anchor.scale.setScalar(stones===3?1.56:.98)
    anchor.position.set(x*(stones===3?15:20),-.54,z*(stones===3?32:37.3)+1.46)
    anchor.rotation.y=-x*.24
    anchor.updateMatrix()
    sculpture(true)
  }
  const objects:T.InstancedMesh[]=[]
  for(const {shape,finish,items} of batches.values()){
    const mesh=new T.InstancedMesh(shape,finish,items.length)
    items.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)})
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
    objects.push(mesh)
  }
  return ()=>objects.forEach(mesh=>mesh.dispose())
}
