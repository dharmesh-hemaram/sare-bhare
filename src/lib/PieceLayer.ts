import * as THREE from 'three'
import { getVariant, type GameState, type Player } from '../../shared/game'
import type { CoinStyle } from './skins'
import { PieceFactory, type PieceModel } from './PieceModels'
import { PIECE_DURATIONS, piecePose, type PiecePhase } from './pieceMotion'

type Motion={phase:PiecePhase;start:number;duration:number;from:THREE.Vector3;to:THREE.Vector3}
type Actor={id:string;player:Player;node:number;model:PieceModel;motion:Motion|null;captured:boolean;selected:boolean;mill:boolean}

/** Stable stone IDs connect authoritative state to independent, interruptible visual motion. */
export class PieceLayer {
  private factory=new PieceFactory()
  private actors=new Map<string,Actor>()
  private style:CoinStyle='classic'
  private previous:GameState|null=null
  private reduced=false
  private selected:number|null=null
  private scene:THREE.Object3D
  private colors:Record<Player,string>
  private wake:()=>void
  private host:HTMLElement
  constructor(scene:THREE.Object3D,colors:Record<Player,string>,wake:()=>void,host:HTMLElement){this.scene=scene;this.colors=colors;this.wake=wake;this.host=host}
  private remove(actor:Actor){this.scene.remove(actor.model.root);for(const m of actor.model.materials)m.dispose();this.actors.delete(actor.id)}
  private clear(){for(const a of this.actors.values())this.remove(a)}
  sync(game:GameState,selected:number|null,style:CoinStyle,reduced:boolean,now=performance.now()) {
    const initial=this.previous===null
    const reset=this.previous!==null&&(game.variant!==this.previous.variant||game.revision<this.previous.revision||(game.history.length===0&&this.previous.history.length>0))
    const changed=style!==this.style
    const missed=this.previous!==null&&game.revision>this.previous.revision+1
    if(reset||changed)this.clear()
    this.style=style;this.selected=selected;this.reduced=reduced
    const points=getVariant(game).points,present=new Set(game.stoneIds.filter(Boolean))
    for(const a of this.actors.values())if(!present.has(a.id)&&!a.captured){
      if(reduced||reset||missed){this.remove(a);continue}
      a.captured=true;a.selected=false;a.mill=false
      a.motion={phase:'capture',start:now,duration:PIECE_DURATIONS[style]*.65,from:a.model.root.position.clone(),to:a.model.root.position.clone()}
    }
    for(const point of points){
      const id=game.stoneIds[point.id],player=game.board[point.id];if(!id||!player)continue
      const target=new THREE.Vector3(point.x-50,0,point.y-50)
      let a=this.actors.get(id)
      if(!a){
        const model=this.factory.create(style,this.colors[player]);model.root.position.copy(target);model.root.userData.stoneId=id;this.scene.add(model.root)
        a={id,player,node:point.id,model,motion:null,captured:false,selected:false,mill:false};this.actors.set(id,a)
        if(!initial&&!changed&&!reset&&!reduced&&!missed)a.motion={phase:'place',start:now,duration:PIECE_DURATIONS[style]*.7,from:target.clone(),to:target.clone()}
      }else if(a.node!==point.id){
        a.motion=reduced||missed?null:{phase:'move',start:now,duration:PIECE_DURATIONS[style],from:a.model.root.position.clone(),to:target.clone()}
        if(!a.motion)a.model.root.position.copy(target)
        a.node=point.id
      }
      a.selected=selected===point.id;a.mill=game.mill.includes(point.id);a.captured=false
    }
    this.previous=game
    if(reduced)for(const a of [...this.actors.values()]){
      if(a.captured){this.remove(a);continue}
      if(a.motion){a.model.root.position.copy(a.motion.to);a.motion=null}
      this.pose(a,now)
    }
    for(const a of this.actors.values())this.pose(a,now)
    this.publish();this.wake()
  }
  setReduced(value:boolean){this.reduced=value;if(this.previous)this.sync(this.previous,this.selected,this.style,value)}
  private pose(a:Actor,now:number) {
    const m=a.model,motion=a.motion
    const t=motion?Math.min(1,Math.max(0,(now-motion.start)/motion.duration)):1
    const p=piecePose(this.style,motion?.phase??'move',t,this.reduced)
    const idle=a.selected&&!this.reduced&&this.style!=='classic'
    const idleLift=idle?(this.style==='skull'?.2: .06)*(1+Math.sin(now*.003)):0
    if(motion){
      m.root.position.lerpVectors(motion.from,motion.to,p.progress)
      m.root.position.y=motion.phase==='move'?0:p.lift
      if(motion.phase==='capture')m.root.position.copy(motion.from).add(new THREE.Vector3(0,p.lift,0))
    }else m.root.position.y=0
    m.root.scale.setScalar(motion?p.scale:1)
    m.body.position.y=(m.body.userData.pivot ?? 0)+(motion?.phase==='move'?p.lift:0)+idleLift
    const direction=motion?.phase==='move'?Math.atan2(motion.to.x-motion.from.x,motion.to.z-motion.from.z):0
    m.body.rotation.set(p.pitch-(this.style==='classic'?0:.12),direction*Math.sin(Math.PI*t),p.roll)
    m.head.rotation.x=idle&&this.style==='human'?Math.sin(now*.003)*.06:0
    m.head.rotation.y=idle&&this.style==='robot'?Math.sin(now*.002)*.08:0
    m.limbs.forEach((limb,index)=>{
      const sign=this.style==='animal'?(index<2?1:-1):(index%2?1:-1)*(index<2?1:-1)
      limb.rotation.x=p.stride*sign*(this.style==='robot'?.42:.62)
    })
    m.wings.forEach((wing,index)=>{wing.rotation.z=p.wing*(index%2===0?-1:1)})
    if(m.tail)m.tail.rotation.y=p.stride*.25+(idle?Math.sin(now*.004)*.16:0)
    for(const material of m.materials){const transparent=p.opacity<1||material===m.shadow.material;if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true}material.opacity=p.opacity}
    const shadow=m.shadow.material as THREE.MeshStandardMaterial;shadow.opacity=p.opacity*.18
    m.shadow.position.y=(.025-m.root.position.y)/p.scale;m.shadow.scale.setScalar(Math.max(.55,1-p.lift*.06))
    // A raised socket must not hide the selection or mill highlight.
    if(this.scene.position.y>0)m.halo.scale.setScalar(1.23)
    m.halo.visible=(a.selected||a.mill)&&!a.captured
    const halo=m.halo.material as THREE.MeshStandardMaterial;halo.color.set(a.mill?'#f4d47b':'#d3eda5')
    if(idle&&this.style==='robot'){const pulse=.7+Math.sin(now*.005)*.2;halo.emissiveIntensity=pulse}
  }
  tick(now:number):boolean {
    let active=false
    for(const a of [...this.actors.values()]){
      this.pose(a,now)
      if(a.motion&&now>=a.motion.start+a.motion.duration){
        if(a.captured){this.remove(a);continue}
        a.model.root.position.copy(a.motion.to);a.motion=null;this.pose(a,now)
      }
      if(a.motion||a.selected&&this.style!=='classic'&&!this.reduced)active=true
    }
    this.publish();return active
  }
  private publish(){
    this.host.dataset.pieceStyle=this.style
    this.host.dataset.pieceCount=String([...this.actors.values()].filter(a=>!a.captured).length)
    this.host.dataset.animating=String([...this.actors.values()].filter(a=>a.motion).length)
    this.host.dataset.piecePositions=JSON.stringify([...this.actors.values()].map(a=>({id:a.id,node:a.node,x:+a.model.root.position.x.toFixed(4),z:+a.model.root.position.z.toFixed(4),captured:a.captured,phase:a.motion?.phase??null})))
  }
  dispose(){this.clear();this.factory.dispose()}
}
