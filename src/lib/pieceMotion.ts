import type { CoinStyle } from './skins'
export type PiecePhase = 'move' | 'place' | 'capture'
export interface PiecePose { progress:number; lift:number; roll:number; pitch:number; stride:number; wing:number; opacity:number; scale:number }
export const PIECE_DURATIONS: Record<CoinStyle,number> = { classic:360, animal:700, robot:840, human:780, bird:960, skull:900 }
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
  if(t===1 && phase!=='capture'){pose.lift=0;pose.roll=0;pose.pitch=0;pose.stride=0;pose.wing=0;pose.opacity=1;pose.scale=1}
  return pose
}
