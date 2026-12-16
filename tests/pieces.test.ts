import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { PieceLayer } from '../src/lib/PieceLayer.ts'
import { PieceFactory } from '../src/lib/PieceModels.ts'
import { piecePose, PIECE_DURATIONS } from '../src/lib/pieceMotion.ts'
import { COIN_STYLES } from '../src/lib/skins.ts'
import { initialGame, applyAction, type GameState } from '../shared/game.ts'

function position(p1:number[],p2:number[]):GameState {
 const state=initialGame();state.placed={P1:9,P2:9}
 for(const [player,points]of[['P1',p1],['P2',p2]] as const)for(const [i,id]of points.entries()){state.board[id]=player;state.stoneIds[id]=`${player}-${i+1}`}
 return state
}
function harness(){const scene=new THREE.Scene(),host={dataset:{}} as unknown as HTMLElement;let wakes=0;const layer=new PieceLayer(scene,{P1:'#eee0ba',P2:'#be755d'},()=>wakes++,host);return{scene,host,layer,get wakes(){return wakes}}}
const actors=(h:ReturnType<typeof harness>)=>JSON.parse(h.host.dataset.piecePositions!) as {id:string;node:number;x:number;z:number;captured:boolean;phase:string|null}[]

for(const {id:style}of COIN_STYLES){
 test(`${style}: bounded motion, exact landing, independent capture, real 3D model`,()=>{
  let previous=-1
  for(let i=0;i<=100;i++){const pose=piecePose(style,'move',i/100);assert.ok(pose.progress>=previous&&pose.progress<=1);previous=pose.progress;for(const value of Object.values(pose))assert.ok(Number.isFinite(value))}
  assert.equal(piecePose(style,'move',0).progress,0);assert.equal(piecePose(style,'move',1).progress,1);assert.equal(piecePose(style,'move',1).lift,0)
  const h=harness(),before=position([0,1,3,7],[8,9,10,12]);h.layer.sync(before,null,style,false,0)
  let state=applyAction(before,'P1',{type:'move',from:3,to:2});h.layer.sync(state,null,style,false,100)
  h.layer.tick(100+PIECE_DURATIONS[style]/2);const mid=actors(h).find(a=>a.id==='P1-3')!;assert.equal(mid.x,45);assert.ok(mid.z<0&&mid.z> -45)
  h.layer.tick(100+PIECE_DURATIONS[style]);const landed=actors(h).find(a=>a.id==='P1-3')!;assert.equal(landed.z,-45);assert.equal(landed.phase,null)
  let meshes=0;h.scene.children.find(o=>o.userData.stoneId==='P1-3')!.traverse(o=>{if(o instanceof THREE.Mesh)meshes++});assert.ok(meshes>=(style==='classic'?4:12))
  state=applyAction(state,'P1',{type:'capture',at:8});h.layer.sync(state,null,style,false,2000);assert.equal(h.host.dataset.pieceCount,'7');assert.ok(actors(h).some(a=>a.captured))
  h.layer.tick(2000+PIECE_DURATIONS[style]*.325)
  const safe=h.scene.children.find(o=>o.userData.stoneId==='P2-2')!
  const base=safe.children.find(o=>o instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;assert.equal(base.material.opacity,1,'Fading one captured figure must not fade other pieces')
  h.layer.tick(3000);assert.equal(actors(h).length,7);assert.ok(!actors(h).some(a=>a.captured));assert.equal(h.host.dataset.animating,'0')
  h.layer.dispose();assert.equal(h.scene.children.length,0)
 })
}

test('families have distinct movement and placement/capture settle correctly',()=>{
 const samples=COIN_STYLES.map(s=>JSON.stringify([piecePose(s.id,'move',.2),piecePose(s.id,'move',.5)]));assert.equal(new Set(samples).size,COIN_STYLES.length)
 for(const {id}of COIN_STYLES){assert.equal(piecePose(id,'place',1).lift,0);assert.equal(piecePose(id,'place',1).opacity,1);assert.equal(piecePose(id,'capture',1).opacity,0);assert.deepEqual(piecePose(id,'move',.2,true),piecePose(id,'move',1))}
})

test('rapid successive moves rebase from the current visual position and still land exactly',()=>{
 const h=harness();let state=position([0,8,16],[2,4,6]);h.layer.sync(state,null,'animal',false,0)
 state=applyAction(state,'P1',{type:'move',from:0,to:1});h.layer.sync(state,null,'animal',false,100);h.layer.tick(275)
 const mid=actors(h).find(a=>a.id==='P1-1')!.x
 state=applyAction(state,'P2',{type:'move',from:2,to:3});h.layer.sync(state,null,'animal',false,275)
 state=applyAction(state,'P1',{type:'move',from:1,to:0});h.layer.sync(state,null,'animal',false,280);assert.equal(actors(h).find(a=>a.id==='P1-1')!.x,mid)
 h.layer.tick(2000);assert.equal(actors(h).find(a=>a.id==='P1-1')!.x,-45);assert.equal(h.host.dataset.animating,'0');h.layer.dispose()
})

test('style switching mid-move replaces presentation without duplicating stone IDs',()=>{
 const h=harness();let state=position([0,8,16],[2,4,6]);h.layer.sync(state,null,'robot',false,0)
 state=applyAction(state,'P1',{type:'move',from:0,to:1});h.layer.sync(state,null,'robot',false,100);h.layer.tick(200);h.layer.sync(state,null,'bird',false,220)
 assert.equal(actors(h).length,6);assert.equal(new Set(actors(h).map(a=>a.id)).size,6);assert.equal(h.host.dataset.pieceStyle,'bird');assert.equal(actors(h).find(a=>a.id==='P1-1')!.x,0);h.layer.dispose()
})

test('reduced motion snaps an in-flight figure and removes captures immediately',()=>{
 const h=harness();let state=position([0,1,3,7],[8,9,10,12]);h.layer.sync(state,null,'bird',false,0)
 state=applyAction(state,'P1',{type:'move',from:3,to:2});h.layer.sync(state,null,'bird',false,100);h.layer.tick(200);h.layer.sync(state,null,'bird',true,220)
 assert.equal(h.host.dataset.animating,'0');assert.equal(actors(h).find(a=>a.id==='P1-3')!.z,-45)
 state=applyAction(state,'P1',{type:'capture',at:8});h.layer.sync(state,null,'bird',true,300);assert.equal(actors(h).length,7);assert.ok(!actors(h).some(a=>a.captured));h.layer.dispose()
})

test('a new game clears outstanding motions and presence-only updates do not replay placement',()=>{
 const h=harness();let state=initialGame();h.layer.sync(state,null,'skull',false,0);state=applyAction(state,'P1',{type:'place',to:0});h.layer.sync(state,null,'skull',false,100);h.layer.tick(2000)
 h.layer.sync(structuredClone(state),null,'skull',false,2100);assert.equal(h.host.dataset.animating,'0')
 h.layer.sync(initialGame(),null,'skull',false,2200);assert.equal(actors(h).length,0);assert.equal(h.scene.children.length,0);h.layer.dispose()
})

test('the model factory can release one family while other figures retain their geometry',()=>{
 const factory=new PieceFactory();const a=factory.create('animal','#ddd'),b=factory.create('robot','#d88');a.materials.forEach(m=>m.dispose());assert.ok(new THREE.Box3().setFromObject(b.root).getSize(new THREE.Vector3()).y>5);b.materials.forEach(m=>m.dispose());factory.dispose()
})

test('movement drives the actual limb, wing, and floating-model transforms',()=>{
 for(const style of ['animal','robot','human','bird','skull'] as const){
  const h=harness();let state=position([0,1,3,7],[8,9,10,12]);h.layer.sync(state,null,style,false,0)
  state=applyAction(state,'P1',{type:'move',from:3,to:2});h.layer.sync(state,null,style,false,100);h.layer.tick(100+PIECE_DURATIONS[style]*.137)
  const root=h.scene.children.find(o=>o.userData.stoneId==='P1-3')!,body=root.children[0] as THREE.Group
  const joints=body.children.filter(o=>o instanceof THREE.Group).slice(1)
  if(style==='bird')assert.ok(joints.some(o=>Math.abs(o.rotation.z)>.1),'Bird wings must flap')
  else if(style==='skull'){assert.ok(body.position.y>0);assert.ok(Math.abs(body.rotation.z)>.01)}
  else assert.ok(joints.some(o=>Math.abs(o.rotation.x)>.1),`${style} limbs must articulate`)
  h.layer.dispose()
 }
})
