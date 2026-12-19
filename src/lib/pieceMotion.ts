import { COLLECTIONS, coinSet, type Collection } from './collections'
import type { CoinStyle } from './skins'
export type PiecePhase = 'move' | 'place' | 'capture'
export interface PiecePose { progress:number; lift:number; roll:number; pitch:number; stride:number; wing:number; opacity:number; scale:number }
export const PIECE_DURATIONS: Record<CoinStyle,number> = { ...Object.fromEntries(COLLECTIONS.map(set => [set.coin, set.duration])) as Record<Collection['coin'], number>, classic:360, animal:700, robot:840, human:780, bird:960, skull:900 }
const clamp=(t:number)=>Math.max(0,Math.min(1,t))
const ease=(t:number)=>{const x=clamp(t);return x*x*(3-2*x)}

/** Presentation-only poses. Endpoints always coincide with authoritative board points. */
export function piecePose(style:CoinStyle, phase:PiecePhase, time:number, reduced=false):PiecePose {
  const t=reduced?1:clamp(time), envelope=Math.sin(Math.PI*t)
  const pose:PiecePose={progress:ease(t),lift:0,roll:0,pitch:0,stride:0,wing:0,opacity:1,scale:1}
  if(phase==='capture') {
    pose.opacity=1-ease(t);pose.scale=1-ease(t)*.85
    pose.lift=style==='bird'?4*t:style==='skull'?-2*t:style==='robot'?-.5*t:Math.sin(Math.PI*t)*1.5
    pose.roll=style==='skull'?t*Math.PI*1.5:style==='animal'?t*.5:0
    pose.pitch=style==='human'?t*.8:style==='robot'?t*.4:0
    pose.wing=style==='bird'?Math.sin(t*Math.PI*10)*.9:0
  } else if(phase==='place') {
    pose.progress=1
    pose.lift=style==='skull'?-1.5*(1-t):(style==='bird'?4:style==='animal'?1.7:1)*(1-ease(t))
    pose.scale=1-Math.sin(Math.PI*t)*.08
    pose.opacity=ease(t*4)
    pose.wing=style==='bird'?Math.sin(t*Math.PI*6)*(1-t):0
    pose.pitch=style==='robot'?Math.sin(t*Math.PI*2)*.1:0
  } else {
    if(style==='robot') {const segment=t===1?5:t*5;pose.progress=(Math.floor(segment)+ease(segment%1))/5}
    pose.lift=style==='animal'?(Math.abs(Math.sin(t*Math.PI*3))*.9+.12)*envelope:style==='human'?Math.abs(Math.sin(t*Math.PI*6))*.15*envelope:style==='bird'?Math.sin(Math.PI*t)*2.3:style==='skull'?Math.sin(Math.PI*t)*1.5:.06*envelope
    pose.stride=Math.sin(t*Math.PI*(style==='animal'?6:10))*envelope
    pose.roll=style==='skull'?Math.sin(t*Math.PI*2)*.25*envelope:style==='human'?Math.sin(t*Math.PI*10)*.04*envelope:0
    pose.pitch=style==='animal'?Math.sin(t*Math.PI*6)*.09*envelope:style==='robot'?Math.sin(t*Math.PI*10)*.05*envelope:0
    pose.wing=style==='bird'?Math.sin(t*Math.PI*12)*.85*envelope:0
  }
  if (t < 1 && coinSet(style)) {
    const oscillate = (cycles:number) => Math.sin(t*Math.PI*cycles)*envelope
    if (phase === 'move') {
      switch (style) {
        case 'diya': pose.lift=.45*envelope; pose.roll=.09*oscillate(4); break
        case 'ship': pose.pitch=.14*oscillate(4); pose.roll=.17*oscillate(2); pose.lift=.42*envelope; break
        case 'rocket': pose.lift=3.2*envelope; pose.pitch=.62*envelope; break
        case 'dragon': pose.lift=2.5*envelope; pose.wing=.85*oscillate(8); pose.roll=.24*oscillate(2); break
        case 'penguin': pose.roll=.24*oscillate(8); pose.wing=.5*oscillate(4); pose.lift=Math.abs(pose.roll)*1.8; break
        case 'octopus': pose.wing=.42*oscillate(6); pose.lift=envelope*(1+.35*oscillate(6)); break
        case 'sweet': pose.lift=1.8*envelope; pose.roll=Math.PI*2*t; break
        case 'snowman': pose.lift=Math.abs(oscillate(2))*1.45; pose.roll=.16*oscillate(2); break
        case 'mummy': pose.pitch=.16*envelope; pose.roll=.09*oscillate(10); break
        case 'crown': pose.pitch=.32*envelope; pose.lift=.32*envelope; break
        case 'lotus': pose.wing=.48*envelope; pose.lift=.9*envelope; break
        case 'hammer': pose.roll=-1.15*envelope; pose.lift=2*envelope; break
        case 'visor': pose.pitch=.55*envelope; pose.lift=.6*envelope; pose.progress=ease(ease(t)); break
        case 'pumpkin': pose.roll=.6*oscillate(3); pose.lift=Math.abs(oscillate(3))*1.2; break
        case 'ninja': pose.pitch=Math.PI*2*t; pose.lift=2.7*envelope; break
        case 'balloon': pose.lift=2.25*envelope; pose.roll=.22*oscillate(2); break
        case 'cricket': pose.pitch=2*Math.PI*t; pose.lift=2*Math.abs(oscillate(2)); break
        case 'boat': pose.lift=.65*envelope; pose.pitch=.22*oscillate(5); break
        case 'lantern': pose.lift=1.7*envelope; pose.roll=.19*oscillate(4); break
        case 'viking': pose.lift=.45*Math.abs(oscillate(4)); pose.roll=.14*oscillate(4); break
      }
    } else if (phase === 'place') {
      pose.lift=2*(1-ease(t)); pose.roll=.18*oscillate(2)
      if (style === 'lotus' || style === 'dragon') pose.wing=.8*envelope
    } else { pose.roll=t*.85; pose.lift=2*t }
  }
  if(t===1 && phase!=='capture'){pose.lift=0;pose.roll=0;pose.pitch=0;pose.stride=0;pose.wing=0;pose.opacity=1;pose.scale=1}
  return pose
}
