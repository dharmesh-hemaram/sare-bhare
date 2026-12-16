import test from 'node:test'
import assert from 'node:assert/strict'
import { VARIANTS,initialGame,applyAction,captureTargets,getPhase,legalDestinations,type GameAction } from '../shared/game.ts'

for(const variant of VARIANTS)test(`${variant.id}: 30 seeded playthroughs preserve stone identities, reserves, captures, and legal turns`,()=>{
 let seed=variant.stones+17;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
 for(let match=0;match<30;match++){
  let state=initialGame(variant.id)
  for(let turn=0;turn<240&&!state.winner&&!state.draw;turn++){
   let actions:GameAction[]=[]
   if(state.capturePending)actions=captureTargets(state).map(at=>({type:'capture',at}))
   else if(getPhase(state)==='placing')actions=variant.points.filter(p=>state.board[p.id]===null).map(p=>({type:'place',to:p.id}))
   else actions=variant.points.flatMap(p=>legalDestinations(state,p.id).map(to=>({type:'move' as const,from:p.id,to})))
   assert.ok(actions.length,'An active player must always have a legal action')
   const source=JSON.stringify([state.board,state.placed,state.stoneIds,state.history.length,state.revision]);const actor=state.turn
   const next=applyAction(state,actor,actions[Math.floor(random()*actions.length)])
   assert.equal(JSON.stringify([state.board,state.placed,state.stoneIds,state.history.length,state.revision]),source,'Incoming state must stay immutable')
   assert.equal(next.revision,state.revision+1);state=next
   const identities=state.stoneIds.filter(Boolean);assert.equal(new Set(identities).size,identities.length)
   for(const p of ['P1','P2'] as const){const stones=state.board.filter(value=>value===p).length;const lost=state.history.filter(m=>m.kind==='capture'&&m.player!==p).length;assert.equal(stones+lost,state.placed[p]);assert.ok(state.placed[p]<=variant.stones)}
   state.board.forEach((owner,i)=>assert.equal(Boolean(owner),Boolean(state.stoneIds[i])))
  }
 }
})
