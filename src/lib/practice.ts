import { applyAction, captureTargets, getPhase, getVariant, legalDestinations, type GameAction, type GameState } from '../../shared/game'

export const basicLaunch = import.meta.env.VITE_PLATFORM === 'crazygames-basic'

// Use the same action validator as a human. Prefer a mill, then block open pairs.
export function computerTurn(game:GameState) {
  const rules=getVariant(game)
  const actions:GameAction[]=game.capturePending
    ? captureTargets(game).map(at=>({type:'capture',at}))
    : getPhase(game)==='placing'
      ? rules.points.filter(p=>!game.board[p.id]).map(p=>({type:'place',to:p.id}))
      : rules.points.flatMap(p=>legalDestinations(game,p.id).map(to=>({type:'move' as const,from:p.id,to})))
  let best=-Infinity, choice=game
  for(const action of actions){
    const next=applyAction(game,game.turn,action)
    let score=Math.random()*2
    if(next.winner==='P2')score+=1000
    if(next.capturePending)score+=100
    for(const line of rules.mills){
      const a=line.filter(i=>next.board[i]==='P1').length
      const b=line.filter(i=>next.board[i]==='P2').length
      if(!b)score-=a===2?12:a
      if(!a)score+=b===2?5:b
    }
    if(score>best){best=score;choice=next}
  }
  return choice
}

/** Against the computer, a long run of moves with no capture ends in a draw so no game runs forever. */
export const MOVE_LIMIT = 40
export function withMoveLimit(game:GameState):GameState {
  if (game.winner || game.draw || game.quietTurns < MOVE_LIMIT) return game
  return { ...game, draw:true, result:`${MOVE_LIMIT} moves in a row without a capture. The game is a draw.` }
}
