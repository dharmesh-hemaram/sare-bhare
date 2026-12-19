import { miniature } from './Miniatures'
import { coinSet } from './collections'
import * as THREE from 'three'
import type { CoinStyle } from './skins'

export interface PieceModel {
  root:THREE.Group; body:THREE.Group; head:THREE.Group; limbs:THREE.Group[]; wings:THREE.Group[]; tail:THREE.Group | null
  halo:THREE.Mesh; shadow:THREE.Mesh; materials:THREE.MeshStandardMaterial[]; baseColor:THREE.Color
}

/** Shared geometry, individual piece materials: a captured piece can fade independently. */
export class PieceFactory {
  private geometries=new Map<string,THREE.BufferGeometry>()
  private geometry(key:string,make:()=>THREE.BufferGeometry){if(!this.geometries.has(key))this.geometries.set(key,make());return this.geometries.get(key)!}
  create(style:CoinStyle,color:string):PieceModel {
    const root=new THREE.Group(),body=new THREE.Group(),head=new THREE.Group()
    root.name=`piece-${style}`;root.add(body);body.add(head)
    const materials:THREE.MeshStandardMaterial[]=[]
    const mat=(value:string,metal=0)=>{const m=new THREE.MeshStandardMaterial({color:value,roughness:metal > 0 ? .4 : .67,metalness:metal,flatShading:style==='skull'});materials.push(m);return m}
    const primary=mat(color,style==='robot'?.5:.12)
    const light=mat('#f5e8cb'),dark=mat('#253a41'),trim=mat('#b9a274',.35),nose=mat('#a6675c'),glass=mat('#8bd7dc',.4)
    const baseColor=new THREE.Color(color)
    function add(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D){const mesh=new THREE.Mesh(g,m);mesh.position.set(x,y,z);mesh.receiveShadow=true;parent.add(mesh);return mesh}
    const sphere=this.geometry('sphere',()=>new THREE.SphereGeometry(1,12,8)),box=this.geometry('box',()=>new THREE.BoxGeometry(1,1,1)),cone=this.geometry('cone',()=>new THREE.ConeGeometry(1,1,6))
    const disk=this.geometry('disk',()=>new THREE.CylinderGeometry(3.15,3.45,.55,28)),rim=this.geometry('rim',()=>new THREE.TorusGeometry(2.8,.12,6,28))
    const oval=(m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number,parent:THREE.Object3D=body)=>{const o=add(sphere,m,x,y,z,parent);o.scale.set(sx,sy,sz);return o}
    const cube=(m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number,parent:THREE.Object3D=body)=>{const o=add(box,m,x,y,z,parent);o.scale.set(sx,sy,sz);return o}
    add(disk,primary,0,.3,0,root)
    const ring=add(rim,trim,0,.6,0,root);ring.rotation.x=-Math.PI/2
    const haloMat=mat('#e3f8aa',.2);haloMat.emissive=new THREE.Color('#bce27b');haloMat.emissiveIntensity=.4
    const halo=add(this.geometry('halo',()=>new THREE.TorusGeometry(3.65,.12,6,32)),haloMat,0,.08,0,root);halo.rotation.x=-Math.PI/2;halo.visible=false
    const shadowMat=mat('#152b24');shadowMat.transparent=true;shadowMat.opacity=.2;shadowMat.depthWrite=false
    const shadow=add(this.geometry('shadow',()=>new THREE.CircleGeometry(3.5,24)),shadowMat,0,.025,.35,root);shadow.rotation.x=-Math.PI/2
    const limbs:THREE.Group[]=[],wings:THREE.Group[]=[];let tail:THREE.Group|null=null
    const joint=(x:number,y:number,z:number,parent:THREE.Object3D=body)=>{const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g}
    const eyes=(y:number,z:number,spacing:number,size=.18)=>{for(const sign of[-1,1]){oval(light,sign*spacing,y,z,size*1.5,size*1.6,size*.7,head);oval(dark,sign*spacing,y-.015,z+.07,size,size*1.15,size*.65,head)}}
    const set=coinSet(style)
    if(set) {
      miniature(set.coin, {body, primary, wings, material:mat, geometry:this.geometry.bind(this)})
    } else if(style==='animal') {
      oval(primary,0,2.0,-.25,1.3,1.05,1.8)
      head.position.set(0,3.5,1.0);oval(primary,0,0,0,1.45,1.25,1.1,head)
      for(const sign of[-1,1]){const ear=add(cone,primary,sign*.95,1.05,-.1,head);ear.scale.set(.55,1.3,.5);ear.rotation.z=-sign*.15;const inner=add(cone,nose,sign*.95,1.12,.13,head);inner.scale.set(.3,.7,.18)}
      oval(light,0,-.4,.9,.8,.42,.35,head);oval(nose,0,-.22,1.17,.22,.15,.15,head);eyes(.15,.98,.6,.18)
      for(const [x,z]of[[-.85,.9],[.85,.9],[-.85,-1.2],[.85,-1.2]]){const leg=joint(x,1.7,z);cube(primary,0,-.5,0,.5,1,.6,leg);oval(light,0,-1,.13,.45,.23,.6,leg);limbs.push(leg)}
      tail=joint(0,2,-1.65);const length=add(this.geometry('tail',()=>new THREE.CapsuleGeometry(.22,1.8,4,6)),primary,0,.65,-.6,tail);length.rotation.x=-.6
      const collar=add(this.geometry('collar',()=>new THREE.TorusGeometry(.7,.14,5,16)),trim,0,2.8,1,body);collar.rotation.x=.4
    } else if(style==='robot') {
      cube(primary,0,2.55,0,2.1,1.8,1.4);cube(trim,0,2.6,.75,1.25,.75,.08);oval(glass,0,2.6,.83,.22,.22,.08)
      head.position.set(0,4.1,0);cube(primary,0,0,0,2.35,1.65,1.7,head);cube(dark,0,.05,.88,1.8,.65,.1,head)
      for(const sign of[-1,1])oval(glass,sign*.5,.05,.96,.23,.23,.08,head)
      cube(light,0,-.48,.91,.9,.1,.06,head);cube(trim,0,1.1,0,.12,.6,.12,head);oval(nose,0,1.45,0,.23,.23,.23,head)
      for(const sign of[-1,1]){
        const arm=joint(sign*1.45,3.2,0);oval(trim,0,0,0,.3,.3,.3,arm);cube(primary,0,-.7,0,.45,1.2,.55,arm);cube(light,0,-1.35,.1,.58,.45,.65,arm);limbs.push(arm)
      }
      for(const sign of[-1,1]){const leg=joint(sign*.6,1.7,0);cube(dark,0,-.5,0,.4,.85,.4,leg);cube(primary,0,-1,.25,.8,.45,1.15,leg);limbs.push(leg)}
    } else if(style==='human') {
      const torso=add(this.geometry('human-torso',()=>new THREE.CylinderGeometry(.8,1.1,1.8,10)),primary,0,2.8,0,body);torso.scale.z=.7
      head.position.set(0,4.3,0);oval(light,0,0,0,.95,1.05,.9,head);const hair=oval(dark,0,.45,-.15,1.02,.75,.9,head);hair.rotation.x=-.25
      oval(light,0,.05,.42,.8,.65,.6,head);for(const sign of[-1,1])oval(dark,sign*.31,.08,.98,.1,.12,.06,head);oval(nose,0,-.2,1.02,.1,.1,.09,head)
      for(const sign of[-1,1]){const arm=joint(sign*.95,3.3,0);const sleeve=cube(primary,0,-.5,0,.45,1,.55,arm);sleeve.rotation.z=sign*.1;oval(light,0,-1.15,0,.24,.28,.25,arm);limbs.push(arm)}
      for(const sign of[-1,1]){const leg=joint(sign*.46,1.9,0);cube(dark,0,-.55,0,.5,1.1,.55,leg);cube(trim,0,-1.15,.2,.7,.35,1,leg);limbs.push(leg)}
    } else if(style==='bird') {
      oval(primary,0,2.1,0,1.35,1.5,1.4);oval(light,0,1.95,1,.85,1,.5)
      head.position.set(0,3.7,.65);oval(primary,0,0,0,1.15,1.1,1.05,head);eyes(.12,.92,.45,.17)
      const beak=add(cone,trim,0,-.25,1.3,head);beak.scale.set(.5,.95,.4);beak.rotation.x=Math.PI/2
      for(const sign of[-1,1]){const wing=joint(sign*1.05,2.8,0);const feather=oval(primary,sign*.4,-.6,-.15,.6,1.15,.3,wing);feather.rotation.z=sign*.25;const tip=oval(trim,sign*.5,-1,-.2,.25,.55,.16,wing);tip.rotation.z=sign*.3;wings.push(wing)}
      tail=joint(0,1.7,-1.1);const feathers=add(cone,primary,0,.35,-.55,tail);feathers.scale.set(.65,1.5,.25);feathers.rotation.x=-.8
      for(const sign of[-1,1])cube(trim,sign*.5,.8,.35,.5,.25,.9)
    } else if(style==='skull') {
      head.position.set(0,3.3,0);oval(light,0,.4,0,1.8,1.75,1.35,head);cube(light,0,-1,.45,2.1,.85,1.15,head)
      for(const sign of[-1,1]){oval(dark,sign*.73,.3,1.16,.56,.63,.22,head);oval(light,sign*1.3,-.65,.9,.5,.5,.45,head)}
      const nasal=add(cone,dark,0,-.5,1.42,head);nasal.scale.set(.28,.55,.08);nasal.rotation.z=Math.PI
      for(let i=0;i<5;i++)cube(light,(i-2)*.35,-1.12,1.09,.28,.54,.3,head)
      for(const sign of[-1,1]){const bone=add(this.geometry('bone',()=>new THREE.CapsuleGeometry(.18,2.6,4,6)),trim,0,1,0,body);bone.rotation.z=sign*.8;bone.rotation.x=.4}
    } else {
      const coin=add(this.geometry('classic-top',()=>new THREE.CylinderGeometry(2.85,2.85,.5,32)),light,0,.85,0,body)
      coin.material=primary
      const face=add(this.geometry('classic-face',()=>new THREE.TorusGeometry(2.25,.1,6,32)),trim,0,1.12,0,body);face.rotation.x=-Math.PI/2
    }
    body.scale.setScalar(style==='classic'?1:set?1.18:1.35)
    if (set) body.position.y=body.userData.pivot=2.4*body.scale.y
    body.position.z=style==='classic'?0:set?1.08:.3
    return {root,body,head,limbs,wings,tail,halo,shadow,materials,baseColor}
  }
  dispose(){for(const g of this.geometries.values())g.dispose();this.geometries.clear()}
}
