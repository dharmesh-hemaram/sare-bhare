import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { getVariant, type GameState, type Point, type VariantId } from '../../shared/game'
import { SCENE_THEMES, type SceneTheme } from '../lib/sceneThemes'
import type { CoinStyle, SkinId } from '../lib/skins'
import { boardRelief } from '../lib/BoardRelief'
import { boardSet } from '../lib/collections'
import { boardTexture, socketTexture } from '../lib/BoardArt'
import { PieceLayer } from '../lib/PieceLayer'

function rng(seed: number) {
  let value = seed
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 }
}
function segmentDistance(x: number, z: number, a: Point, b: Point) {
  const dx = b.x - a.x, dz = b.y - a.y
  const t = Math.max(0, Math.min(1, ((x + 50 - a.x) * dx + (z + 50 - a.y) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x + 50 - a.x - t * dx, z + 50 - a.y - t * dz)
}

function groundTexture(color: string, wood = false) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = color; ctx.fillRect(0, 0, 256, 256)
  const random = rng(122)
  for (let i = 0; i < (wood ? 300 : 2000); i++) {
    ctx.globalAlpha = random() * (wood ? .13 : .11)
    ctx.fillStyle = random() > .5 ? '#fff8d9' : '#263c32'
    if (wood) ctx.fillRect(0, random() * 256, 256, .4 + random())
    else { const r = .5 + random() * 2; ctx.beginPath(); ctx.ellipse(random() * 256, random() * 256, r, r * .7, 0, 0, Math.PI * 2); ctx.fill() }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** A fixed projection keeps the physical landings aligned with the accessible HTML controls. */
export default function TerrainBoard({ skin, variant, game, selected, coinStyle }: { skin: SkinId; variant: VariantId; game: GameState; selected:number|null; coinStyle:CoinStyle }) {
  const ref = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const piecesRef=useRef<PieceLayer|null>(null)
  const latest=useRef({game,selected,coinStyle})
  latest.current={game,selected,coinStyle}

  useEffect(() => {
    const host = ref.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, powerPreference:'low-power' }) }
    catch { return }
    const config = SCENE_THEMES[skin]
    const definition = getVariant(variant)
    const random = rng(221 + definition.stones * 9)
    const edges = definition.points.flatMap(p => definition.adjacency[p.id].filter(id => id > p.id).map(id => [p, definition.points[id]] as const))
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-58, 58, 46.4, -46.4, .1, 400)
    camera.position.set(0, 120, 90); camera.lookAt(0, 0, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.domElement.setAttribute('aria-hidden', 'true')
    host.appendChild(renderer.domElement)
    scene.add(new THREE.HemisphereLight('#f4f4df', '#52604b', 2.2))
    const sun = new THREE.DirectionalLight('#fff3da', 3.4)
    sun.position.set(-48, 85, -38); sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = sun.shadow.camera.bottom = -75; sun.shadow.camera.right = sun.shadow.camera.top = 75
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 180
    sun.shadow.normalBias = .16; sun.shadow.bias = -.0003; sun.shadow.radius = 3
    scene.add(sun)

    const materials: THREE.Material[] = [], geometries: THREE.BufferGeometry[] = [], textures: THREE.Texture[] = []
    const standard = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness:.85, metalness:.02, flatShading:true, ...extra }); materials.push(m); return m
    }
    const geo = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g }
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o
    }
    const collection = boardSet(skin)
    const groundMap = collection ? boardTexture(collection,definition.stones,random) : groundTexture(config.ground, skin === 'wood' || skin === 'manuscript'); textures.push(groundMap)
    const paint = (map:THREE.Texture) => {
      const material=new THREE.MeshBasicMaterial({map,toneMapped:false})
      materials.push(material)
      return material
    }
    const ground = collection ? paint(groundMap) : standard('#ffffff', { map:groundMap, roughness:skin === 'glass' ? .3 : .95, metalness:skin === 'glass' ? .25 : .02 })
    const bed = standard(config.bank), edge = standard(config.edge), path = standard(config.path), pad = standard(config.pad), accent = standard(config.accent)
    mesh(geo(new THREE.BoxGeometry(112, 2.8, 112)), edge, 0, -2.6, 0)
    mesh(geo(new THREE.BoxGeometry(112, .9, 112)), ground, 0, -1.05, 0)

    // The painted surface retains its palette. A transparent receiver just above
    // it lets the raised details cast shadows onto the artwork.
    const releaseRelief=collection && boardRelief(collection,definition.stones,scene,geometries,materials)
    if(collection){
      const shade=new THREE.ShadowMaterial({color:'#120b27',opacity:.55,depthWrite:false})
      materials.push(shade)
      const receiver=mesh(geo(new THREE.PlaneGeometry(112,112)),shade,0,-.58,0)
      receiver.rotation.x=-Math.PI/2
      receiver.castShadow=false
      path.roughness=.32
      path.metalness=.26
      path.flatShading=false
      bed.roughness=.5
      pad.metalness=.32
    }
    const flowing = config.route === 'water' || config.route === 'lava' || config.terrain === 'beach'
    const flow = new THREE.ShaderMaterial({
      uniforms:{ time:{value:0}, lava:{value:config.route === 'lava' ? 1 : 0}, deep:{value:new THREE.Color(config.terrain === 'beach' ? '#269bb0' : config.path)}, foam:{value:new THREE.Color(config.route === 'lava' ? '#ffd180' : '#b9f4eb')} },
      vertexShader:'varying vec3 world; void main(){ vec4 p=modelMatrix*vec4(position,1.); world=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader:'uniform float time; uniform float lava; uniform vec3 deep; uniform vec3 foam; varying vec3 world; void main(){ float waves=sin(world.x*1.7+sin(world.z*.8-time)*1.4-time*1.4)*sin(world.z*1.2+world.x*.23+time*.6); float shine=pow(max(0.,waves),7.); vec3 color=mix(deep,foam,shine*(.4+lava*.35)); color+=vec3(.04)*sin(world.x*.3+world.z*.5+time); gl_FragColor=vec4(color,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }); materials.push(flow)
    if (config.terrain === 'beach') {
      const ocean = mesh(geo(new THREE.PlaneGeometry(112,112)), flow, 0, -.54, 0); ocean.rotation.x = -Math.PI / 2; ocean.castShadow = false
    }

    const routeWidth = collection ? 1.76 : config.route === 'inlay' ? 1.3 : 3.6
    const cobbleGeometry=geo(new THREE.DodecahedronGeometry(1,0))
    for (const [a,b] of edges) {
      const dx = b.x-a.x, dz = b.y-a.y, length = Math.hypot(dx,dz)
      const x=(a.x+b.x)/2-50, z=(a.y+b.y)/2-50, angle=-Math.atan2(dz,dx)
      const bankWidth = routeWidth + (config.route === 'sand' ? 2.8 : 1.1)
      const bank = mesh(geo(new THREE.BoxGeometry(length, .5, bankWidth)), bed, x, config.route==='stones'?-.7:-.35, z); bank.rotation.y = angle
      if(collection) {
        const rail=mesh(geo(new THREE.CylinderGeometry(.88,.88,length-6.8,12)),path,x,-.24,z)
        rail.rotation.order='YXZ'
        rail.rotation.set(0,angle,Math.PI/2)
        rail.scale.x=.68
      } else if (config.route === 'stones') {
        const tiles = Math.ceil(length / 2.8)
        for (let i=0; i<tiles; i++) {
          const t=(i+.5)/tiles
          const tile=mesh(cobbleGeometry, i%3 ? path : pad, a.x-50+dx*t, -.4, a.y-50+dz*t)
          tile.scale.set(length/tiles*.49,.35,routeWidth*.52)
          tile.rotation.y=angle+(random()-.5)*.14
        }
      } else {
        const strip=mesh(geo(new THREE.BoxGeometry(length,.26,routeWidth)), config.route === 'water' || config.route === 'lava' ? flow : path, x,-.22,z)
        strip.rotation.y=angle; strip.castShadow=false
      }
      if (config.route === 'road') {
        const marks=Math.floor(length/4)
        for(let i=0;i<marks;i++) { const t=(i+.5)/marks; if(definition.points.some(p=>Math.hypot(p.x-a.x-dx*t,p.y-a.y-dz*t)<4.8))continue; const mark=mesh(geo(new THREE.BoxGeometry(1.7,.03,.15)),accent,a.x-50+dx*t,.03,a.y-50+dz*t);mark.rotation.y=angle;mark.castShadow=false }
      }
    }

    // Every playable position is a physical, theme-specific landing, with its top at y=0.
    const landingGeometry=geo(new THREE.CylinderGeometry(4.1,collection?4.86:4.35,collection?1.63:.9,config.landing==='basalt'?7:24))
    const ringGeometry=geo(new THREE.TorusGeometry(collection?3.69:3.35,collection ? .43 : .13,8,32))
    const landingWood = groundTexture(config.pad, true); textures.push(landingWood)
    const woodMat = standard('#ffffff',{map:landingWood})
    const stamp = collection && socketTexture(collection)
    if (stamp) textures.push(stamp)
    const seal = stamp && {geometry:geo(new THREE.CircleGeometry(3.42,32)), material:paint(stamp)}
    const ringMat = standard(collection || config.landing==='basalt'?config.accent:config.edge,{roughness:.55,emissive:config.landing==='basalt'?config.path:'#000000',emissiveIntensity:.3})
    if(collection){
      ringMat.roughness=.26
      ringMat.metalness=.52
      ringMat.flatShading=false
    }
    for(const point of definition.points) {
      const x=point.x-50,z=point.y-50
      if(config.landing==='plaza') {
        mesh(geo(new THREE.BoxGeometry(7.7,.85,7.7)),pad,x,-.425,z)
        for(const side of [-1,1]) { const step=mesh(geo(new THREE.BoxGeometry(5.5,.2,.4)),accent,x,-.05,z+side*3.3);step.castShadow=false }
      } else {
        mesh(landingGeometry, config.landing==='dock'||config.landing==='stump'?woodMat:pad,x,collection?-.42:-.45,z)
      }
      if (seal) {
        const badge=mesh(seal.geometry,seal.material,x,.412,z)
        badge.rotation.x=-Math.PI/2
        badge.castShadow=false
      }
      const ring=mesh(ringGeometry,ringMat,x,collection ? .56 : .025,z);ring.rotation.x=-Math.PI/2;ring.castShadow=false
      if(config.landing==='stump') for(const radius of [1.1,2.1]) {const growth=mesh(geo(new THREE.TorusGeometry(radius,.07,4,22)),ringMat,x,.025,z);growth.rotation.x=-Math.PI/2;growth.castShadow=false}
      if(config.landing==='dock') for(const offset of [-1.7,0,1.7]) { const seam=mesh(geo(new THREE.BoxGeometry(.07,.025,Math.sqrt(3.8**2-offset**2)*2)),ringMat,x+offset,.025,z);seam.castShadow=false }
      if(config.landing==='island') {
        for(let i=0;i<3;i++) { const a=i*2.1;const shell=mesh(geo(new THREE.SphereGeometry(.32,6,4)),accent,x+Math.cos(a)*3.6,.15,z+Math.sin(a)*3.6);shell.scale.y=.5; shell.castShadow=false }
      }
    }

    buildScenery(config)
    function buildScenery(theme: SceneTheme) {
      if(theme.terrain==='formal') {
        const frame=standard(theme.path,{metalness:skin==='manuscript'?.6:.15,roughness:.4})
        for(const sign of [-1,1]) {
          mesh(geo(new THREE.BoxGeometry(109,1,1.2)),frame,0,-.3,sign*54)
          mesh(geo(new THREE.BoxGeometry(1.2,1,109)),frame,sign*54,-.3,0)
        }
        if(collection) {
          const jewel=standard(collection.ornament,{roughness:.26,metalness:.32})
          const crystal=geo(new THREE.OctahedronGeometry(1.9))
          const cap=geo(new THREE.CylinderGeometry(2.3,2.7,1.1,8))
          const gem=geo(new THREE.SphereGeometry(.78,10,8))
          for(const x of [-52,52]) for(const z of [-52,52]) {
            mesh(cap,accent,x,-.05,z)
            mesh(crystal,jewel,x,.5,z).rotation.y=Math.PI/4
            for(const t of [9,15,22,30,37]){
              mesh(gem,jewel,x,0,Math.sign(z)*t)
              mesh(gem,jewel,Math.sign(x)*t,0,z)
            }
          }
          return
        }
        for(const x of [-53,53]) for(const z of [-53,53]) mesh(geo(new THREE.SphereGeometry(1.4,12,8)),frame,x,.2,z)
        return
      }
      const occupied:{x:number;z:number;r:number}[]=[]
      const vegetation = [standard(theme.vegetation),standard(theme.vegetation).clone(),standard(theme.accent)]
      materials.push(vegetation[1]);vegetation[1].color.offsetHSL(.015,.04,.08)
      const trunk=standard(theme.terrain==='beach'?'#b49467':'#796047')
      const rockMat=[standard(theme.terrain==='volcano'?'#51555d':'#a2aea2'),standard(theme.terrain==='volcano'?'#393e46':'#7d928c'),standard(theme.accent)]
      const snow=standard('#f4f2df')
      const cone=geo(new THREE.ConeGeometry(1,1,6)), boulder=geo(new THREE.DodecahedronGeometry(1,0)), crown=geo(new THREE.IcosahedronGeometry(1,1)), stem=geo(new THREE.CylinderGeometry(.18,.25,1,5))
      const cityMaterials=['#c9c2ad','#afc3be','#e0d8bd','#a2b7b6'].map(c=>standard(c))
      const darkRoof=standard('#536d71'), windowMat=standard('#e8deb1',{emissive:'#d8b974',emissiveIntensity:.15})
      const box=geo(new THREE.BoxGeometry(1,1,1)), leaf=geo(new THREE.ConeGeometry(1,1,4))
      function clear(x:number,z:number,r:number,h:number) {
        for(const lift of [0,h*.38,h*.75]) {
          if(edges.some(([a,b])=>segmentDistance(x,z-lift,a,b)<r+routeWidth/2+.55)) return false
          if(definition.points.some(p=>Math.hypot(p.x-50-x,p.y-50-z+lift)<r+4.7)) return false
        }
        return !occupied.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+r+.7)
      }
      const candidates: {x:number;z:number;border:boolean}[]=[]
      for(let z=-51;z<=51;z+=4.1) for(let x=-51;x<=51;x+=4.1) candidates.push({x:x+(random()-.5)*2,z:z+(random()-.5)*2,border:Math.max(Math.abs(x),Math.abs(z))>46})
      candidates.sort((a,b)=>Number(b.border)-Number(a.border))
      let count=0
      for(const candidate of candidates) {
        if(count> (theme.terrain==='forest'?140:95))break
        const {x,z,border}=candidate
        const r=theme.terrain==='grass'?1.7+random():theme.terrain==='city'?1.5+random()*.9:2+random()*1.9
        const height=theme.terrain==='mountains'||theme.terrain==='volcano'?r*(1.8+random()*1.2):theme.terrain==='forest'?r*2.3:theme.terrain==='city'?3+random()*5:theme.terrain==='beach'?r*1.8:r
        if(Math.abs(x)+r>55||Math.abs(z)+r>55||!clear(x,z,r,height))continue
        occupied.push({x,z,r});count++
        const group=new THREE.Group();group.position.set(x,-.5,z);scene.add(group)
        if(theme.terrain==='mountains'||theme.terrain==='volcano') {
          const peak=mesh(cone,rockMat[count%2],0,height/2,0,group);peak.scale.set(r,height,r);peak.rotation.y=random()*6
          const foot=mesh(boulder,rockMat[(count+1)%2],r*.25,r*.22,r*.2,group);foot.scale.set(r*.9,r*.55,r*.8)
          if(theme.terrain==='mountains') {const cap=mesh(cone,snow,0,height*.86,0,group);cap.scale.set(r*.3,height*.3,r*.3);cap.rotation.y=peak.rotation.y}
          else {const ember=mesh(geo(new THREE.TorusGeometry(r*.5,.07,4,10)),ringMat,0,.3,0,group);ember.rotation.x=-Math.PI/2}
        } else if(theme.terrain==='forest') {
          const base=mesh(crown,vegetation[count%2],0,.35,0,group);base.scale.set(r*1.15,.65,r)
          const tree=mesh(stem,trunk,0,height*.3,0,group);tree.scale.set(1,height*.6,1)
          for(let layer=0;layer<3;layer++) {const treeTop=mesh(cone,vegetation[(count+layer)%2],0,height*(.42+layer*.21),0,group);treeTop.scale.set(r*(1-layer*.22),height*.55,r*(1-layer*.22));treeTop.rotation.y=count}
        } else if(theme.terrain==='grass') {
          const mound=mesh(crown,vegetation[count%2],0,.2,0,group);mound.scale.set(r,.8,r)
          for(let i=0;i<3;i++) {const tuft=mesh(leaf,vegetation[(count+i)%2],(random()-.5)*r,1,(random()-.5)*r,group);tuft.scale.set(.4,1.7+random(),.4);tuft.rotation.z=(random()-.5)*.4}
        } else if(theme.terrain==='city') {
          const building=mesh(box,cityMaterials[count%4],0,height*.5,0,group);building.scale.set(r*1.5,height,r*1.35)
          const roof=mesh(box,darkRoof,0,height+.12,0,group);roof.scale.set(r*1.65,.3,r*1.5)
          for(let floor=1;floor<height-1;floor+=1.4) for(const side of [-.4,.4]) {
            const window=mesh(box,windowMat,side*r,floor,r*.68+.02,group);window.scale.set(.45,.55,.04);window.castShadow=false
          }
          const garden=mesh(crown,vegetation[0],r,.5,r,group);garden.scale.set(.8,.6,.8)
        } else if(theme.terrain==='beach') {
          const island=mesh(geo(new THREE.CylinderGeometry(r,r*1.2,.65,10)),path,0,.2,0,group)
          island.receiveShadow=true
          const palm=mesh(stem,trunk,0,height*.45,0,group);palm.scale.set(1,height*.9,1);palm.rotation.z=.13
          for(let i=0;i<5;i++) {const frond=mesh(leaf,vegetation[i%2],Math.cos(i*1.256)*r*.45,height*.9,Math.sin(i*1.256)*r*.45,group);frond.scale.set(.45,r*1.6,.2);frond.rotation.z=.95;frond.rotation.y=i*1.256}
        } else {
          for(let i=0;i<3;i++) {const rock=mesh(boulder,rockMat[i%2],(i-1)*r*.4,r*.35,(i%2)*r*.3,group);rock.scale.set(r*.65,r*(.5+random()*.4),r*.65);rock.rotation.set(random(),random(),random())}
        }
        if(!border&&count%4===0&&theme.terrain!=='beach'&&theme.terrain!=='city') {const pebble=mesh(boulder,bed,x+r,-.2,z+r);pebble.scale.set(.4,.3,.5)}
      }
      host.dataset.features=String(count)
    }

    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame=0,last=0,disposed=false,isLost=false
    const start=performance.now()
    function wake(){if(!frame&&!disposed&&!isLost)frame=requestAnimationFrame(animate)}
    // Project only height into the pointer offset. The entire y=0 play plane
    // stays pinned to its HTML targets, even at the limits of the tilt.
    const grid=host.parentElement!
    const tilt=new THREE.Vector2(), targetTilt=new THREE.Vector2()
    const projection=camera.projectionMatrix.clone()
    const shear=new THREE.Matrix4()
    camera.updateMatrixWorld()
    function pointView(event:PointerEvent) {
      if(reduced.matches)return
      const rect=grid.getBoundingClientRect()
      targetTilt.set(((event.clientX-rect.left)/rect.width-.5)*.56,((event.clientY-rect.top)/rect.height-.5)*.32)
      wake()
    }
    function restView() { targetTilt.set(0,0); wake() }
    if(collection){
      grid.addEventListener('pointermove',pointView)
      grid.addEventListener('pointerdown',pointView)
      grid.addEventListener('pointerleave',restView)
      grid.addEventListener('pointercancel',restView)
    }
    function updateView() {
      if(!collection)return false
      if(reduced.matches)targetTilt.set(0,0)
      if(tilt.equals(targetTilt))return false
      tilt.lerp(targetTilt,.28)
      if(reduced.matches||tilt.distanceToSquared(targetTilt)<.00001)tilt.copy(targetTilt)
      shear.makeShear(0,0,tilt.x,tilt.y,0,0)
      camera.projectionMatrix.copy(projection).multiply(camera.matrixWorldInverse).multiply(shear).multiply(camera.matrixWorld)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      return !tilt.equals(targetTilt)
    }
    function animate(now:number){
      frame=0
      if(disposed||isLost)return
      if(document.hidden)return
      if(now-last<40){wake();return}
      last=now
      const tilting=updateView()
      const active=pieces.tick(now)
      flow.uniforms.time.value=reduced.matches?0:(now-start)/1000
      renderer.render(scene,camera)
      if(tilting||active||flowing&&!reduced.matches)wake()
    }
    const css=getComputedStyle(host.closest('.app')!)
    const figures=new THREE.Group()
    figures.position.y=collection ? .44 : 0
    scene.add(figures)
    const pieces=new PieceLayer(figures,{P1:css.getPropertyValue('--p1').trim()||'#e9d8b6',P2:css.getPropertyValue('--p2').trim()||'#b97960'},wake,host)
    piecesRef.current=pieces
    pieces.sync(latest.current.game,latest.current.selected,latest.current.coinStyle,reduced.matches)
    host.dataset.piecesReady='true'
    const size = () => {
      const {width,height}=host.getBoundingClientRect()
      renderer.setSize(Math.max(1,width),Math.max(1,height),false)
      renderer.shadowMap.needsUpdate=true; renderer.render(scene,camera);wake()
    }
    const observer=new ResizeObserver(size);observer.observe(host);size();setReady(true)
    const motion=()=>{pieces.setReduced(reduced.matches);wake()}
    const visibility=()=>{if(!document.hidden)wake()}
    reduced.addEventListener('change',motion);document.addEventListener('visibilitychange',visibility);wake()
    const lost=(e:Event)=>{e.preventDefault();isLost=true;setReady(false);host.dataset.piecesReady='false';cancelAnimationFrame(frame);frame=0}
    renderer.domElement.addEventListener('webglcontextlost',lost)
    return ()=>{
      grid.removeEventListener('pointermove',pointView)
      grid.removeEventListener('pointerdown',pointView)
      grid.removeEventListener('pointerleave',restView)
      grid.removeEventListener('pointercancel',restView)
      releaseRelief?.()
      disposed=true;observer.disconnect();reduced.removeEventListener('change',motion);document.removeEventListener('visibilitychange',visibility);cancelAnimationFrame(frame);pieces.dispose();piecesRef.current=null;host.dataset.piecesReady='false'
      renderer.domElement.removeEventListener('webglcontextlost',lost)
      for(const m of new Set(materials))m.dispose()
      for(const g of new Set(geometries))g.dispose()
      for(const t of textures)t.dispose()
      renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
    }
  }, [skin,variant])

  useEffect(()=>{piecesRef.current?.sync(game,selected,coinStyle,window.matchMedia('(prefers-reduced-motion: reduce)').matches)},[game,selected,coinStyle])

  return <div ref={ref} className="terrain-scene" data-ready={ready} data-scene={skin} aria-hidden="true" />
}
