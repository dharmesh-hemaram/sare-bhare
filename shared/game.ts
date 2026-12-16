export type Player = 'P1' | 'P2';
export type VariantId = 'three' | 'six' | 'nine' | 'twelve';

export interface Point {
  id: number;
  x: number;
  y: number;
  label: string;
}

export interface Variant {
  id: VariantId;
  name: string;
  shortName: string;
  stones: number;
  description: string;
  points: Point[];
  adjacency: Record<number, number[]>;
  mills: number[][];
  firstMillWins: boolean;
  flying: boolean;
  protectMills: boolean;
  blocked: 'skip' | 'lose';
  fullBoardDraw: boolean;
}

export interface MoveEntry {
  id: number;
  player: Player;
  text: string;
  kind: 'place' | 'move' | 'capture' | 'resign' | 'skip';
}

export interface GameState {
  variant: VariantId;
  board: (Player | null)[];
  stoneIds: (string | null)[];
  turn: Player;
  placed: Record<Player, number>;
  capturePending: boolean;
  mill: number[];
  winner: Player | null;
  draw: boolean;
  result: string | null;
  history: MoveEntry[];
  revision: number;
  quietTurns: number;
  positions: Record<string, number>;
}

export type GameAction =
  | { type: 'place'; to: number }
  | { type: 'move'; from: number; to: number }
  | { type: 'capture'; at: number }
  | { type: 'resign' };

export const MILLS: number[][] = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];

export const ADJACENCY: Record<number, number[]> = {
  0: [1, 7], 1: [0, 2, 9], 2: [1, 3], 3: [2, 4, 11],
  4: [3, 5], 5: [4, 6, 13], 6: [5, 7], 7: [0, 6, 15],
  8: [9, 15], 9: [1, 8, 10, 17], 10: [9, 11], 11: [3, 10, 12, 19],
  12: [11, 13], 13: [5, 12, 14, 21], 14: [13, 15], 15: [7, 14, 8, 23],
  16: [17, 23], 17: [9, 16, 18], 18: [17, 19], 19: [11, 18, 20],
  20: [19, 21], 21: [13, 20, 22], 22: [21, 23], 23: [15, 22, 16],
};

export const POINTS: Point[] = [
  { id: 0, x: 5, y: 5, label: 'A7' },
  { id: 1, x: 50, y: 5, label: 'D7' },
  { id: 2, x: 95, y: 5, label: 'G7' },
  { id: 3, x: 95, y: 50, label: 'G4' },
  { id: 4, x: 95, y: 95, label: 'G1' },
  { id: 5, x: 50, y: 95, label: 'D1' },
  { id: 6, x: 5, y: 95, label: 'A1' },
  { id: 7, x: 5, y: 50, label: 'A4' },
  { id: 8, x: 20, y: 20, label: 'B6' },
  { id: 9, x: 50, y: 20, label: 'D6' },
  { id: 10, x: 80, y: 20, label: 'F6' },
  { id: 11, x: 80, y: 50, label: 'F4' },
  { id: 12, x: 80, y: 80, label: 'F2' },
  { id: 13, x: 50, y: 80, label: 'D2' },
  { id: 14, x: 20, y: 80, label: 'B2' },
  { id: 15, x: 20, y: 50, label: 'B4' },
  { id: 16, x: 35, y: 35, label: 'C5' },
  { id: 17, x: 50, y: 35, label: 'D5' },
  { id: 18, x: 65, y: 35, label: 'E5' },
  { id: 19, x: 65, y: 50, label: 'E4' },
  { id: 20, x: 65, y: 65, label: 'E3' },
  { id: 21, x: 50, y: 65, label: 'D3' },
  { id: 22, x: 35, y: 65, label: 'C3' },
  { id: 23, x: 35, y: 50, label: 'C4' },
];

function connections(size: number, edges: number[][]): Record<number, number[]> {
  const adjacency: Record<number, number[]> = Object.fromEntries(Array.from({ length: size }, (_, at) => [at, []]));
  for (const line of edges) {
    for (let index = 1; index < line.length; index += 1) {
      const from = line[index - 1];
      const to = line[index];
      if (!adjacency[from].includes(to)) adjacency[from].push(to);
      if (!adjacency[to].includes(from)) adjacency[to].push(from);
    }
  }
  return adjacency;
}

const THREE_MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const SIX_MILLS = MILLS.slice(0, 8).map(mill => [...mill]);
const TWELVE_MILLS = [...MILLS.map(mill => [...mill]), [0, 8, 16], [2, 10, 18], [4, 12, 20], [6, 14, 22]];

/** All boards keep Sare Bhare's adjacent movement, unrestricted captures, and skipped blocked turns. */
export const VARIANTS: Variant[] = [
  {
    id: 'three', name: "Three Men's Morris", shortName: 'Three', stones: 3,
    description: 'Three stones. Nine points. Your first mill wins.',
    points: Array.from({ length: 9 }, (_, id) => ({
      id, x: 5 + (id % 3) * 45, y: 5 + Math.floor(id / 3) * 45,
      label: `${'ABC'[id % 3]}${3 - Math.floor(id / 3)}`,
    })),
    adjacency: connections(9, THREE_MILLS), mills: THREE_MILLS,
    firstMillWins: true, flying: false, protectMills: false, blocked: 'skip', fullBoardDraw: false,
  },
  {
    id: 'six', name: "Six Men's Morris", shortName: 'Six', stones: 6,
    description: 'Two squares. Six stones each. A compact battle of mills.',
    points: POINTS.slice(0, 16).map(point => ({ ...point })),
    adjacency: connections(16, [...SIX_MILLS, [1, 9], [3, 11], [5, 13], [7, 15]]), mills: SIX_MILLS,
    firstMillWins: false, flying: false, protectMills: false, blocked: 'skip', fullBoardDraw: false,
  },
  {
    id: 'nine', name: 'Sare Bhare · Nine', shortName: 'Nine', stones: 9,
    description: 'The original. Any rival stone can be captured. Blocked turns are skipped.',
    points: POINTS, adjacency: ADJACENCY, mills: MILLS,
    firstMillWins: false, flying: false, protectMills: false, blocked: 'skip', fullBoardDraw: false,
  },
  {
    id: 'twelve', name: "Twelve Men's Morris", shortName: 'Twelve', stones: 12,
    description: 'Twelve stones and diagonal mills. More connections, more possibilities.',
    points: POINTS.map(point => ({ ...point })),
    adjacency: connections(24, TWELVE_MILLS), mills: TWELVE_MILLS,
    firstMillWins: false, flying: false, protectMills: false, blocked: 'skip', fullBoardDraw: true,
  },
];

export function getVariant(stateOrId: GameState | VariantId): Variant {
  const id = typeof stateOrId === 'string' ? stateOrId : stateOrId?.variant;
  const variant = VARIANTS.find(candidate => candidate.id === id);
  if (!variant) throw new Error('Unknown game variant.');
  return variant;
}

export function initialGame(variant: VariantId = 'nine'): GameState {
  const definition = getVariant(variant);
  return {
    variant,
    board: Array<Player | null>(definition.points.length).fill(null),
    stoneIds: Array<string | null>(definition.points.length).fill(null),
    turn: 'P1',
    placed: { P1: 0, P2: 0 },
    capturePending: false,
    mill: [],
    winner: null,
    draw: false,
    result: null,
    history: [],
    revision: 0,
    quietTurns: 0,
    positions: {},
  };
}

export function otherPlayer(player: Player): Player {
  return player === 'P1' ? 'P2' : 'P1';
}

export function pieceCount(state: GameState, player: Player): number {
  return state.board.filter(piece => piece === player).length;
}

export function getPhase(state: GameState): 'placing' | 'moving' {
  const { stones } = getVariant(state);
  return state.placed.P1 === stones && state.placed.P2 === stones ? 'moving' : 'placing';
}

function validPoint(state: GameState, point: number): boolean {
  return Number.isInteger(point) && point >= 0 && point < getVariant(state).points.length;
}

/** Sare Bhare allows any opposing stone to be captured, including stones in a mill. */
export function captureTargets(state: GameState): number[] {
  const variant = getVariant(state);
  if (!state.capturePending || state.winner || state.draw || variant.firstMillWins) return [];
  const opponent = otherPlayer(state.turn);
  const pieces = variant.points.filter(point => state.board[point.id] === opponent).map(point => point.id);
  if (!variant.protectMills) return pieces;
  const protectedPoints = new Set(variant.mills.filter(mill => mill.every(at => state.board[at] === opponent)).flat());
  const exposed = pieces.filter(at => !protectedPoints.has(at));
  return exposed.length ? exposed : pieces;
}

/** Sare Bhare house rules: every move follows a line, including at three stones. */
export function legalDestinations(state: GameState, from: number): number[] {
  const variant = getVariant(state);
  if (!validPoint(state, from) || state.winner || state.draw || state.capturePending ||
      getPhase(state) !== 'moving' || state.board[from] !== state.turn) return [];
  const count = pieceCount(state, state.turn);
  if (count < 3) return [];
  const candidates = variant.flying && count === 3 ? variant.points.map(point => point.id) : variant.adjacency[from];
  return candidates.filter(at => state.board[at] === null);
}

function positionKey(state: GameState): string {
  return `${state.variant}:${state.turn}:${state.board.map(piece => piece === 'P1' ? '1' : piece === 'P2' ? '2' : '.').join('')}`;
}

function completeTurn(state: GameState, wasMoving: boolean, captured: boolean): GameState {
  const variant = getVariant(state);
  const player = state.turn;
  state.turn = otherPlayer(player);
  state.capturePending = false;
  state.mill = [];
  if (getPhase(state) !== 'moving') return state;
  state.quietTurns = captured || !wasMoving ? 0 : state.quietTurns + 1;

  // In Twelve, a last-placement mill earns its capture before this check is reached.
  if (variant.fullBoardDraw && state.board.every(piece => piece !== null)) {
    state.draw = true;
    state.result = 'The board is full after placement, with no capture left to resolve.';
    return state;
  }

  // Check only after a whole turn, including the capture earned by the final placement.
  for (const candidate of [state.turn, player]) {
    if (pieceCount(state, candidate) < 3) {
      state.winner = otherPlayer(candidate);
      state.result = 'Opponent has fewer than three stones.';
      return state;
    }
  }
  if (!variant.points.some(point => legalDestinations(state, point.id).length > 0)) {
    if (variant.blocked === 'lose') {
      state.winner = player;
      state.result = 'Opponent has no legal moves.';
      return state;
    }
    const skipped = state.turn;
    state.turn = player;
    state.history.push({
      id: state.history.length + 1,
      player: skipped,
      text: 'No legal moves; turn skipped',
      kind: 'skip',
    });
  }

  const key = positionKey(state);
  state.positions[key] = (state.positions[key] ?? 0) + 1;
  return state;
}

function afterStone(state: GameState, to: number, wasMoving: boolean): GameState {
  const variant = getVariant(state);
  const formed = variant.mills.filter(mill => mill.includes(to) && mill.every(at => state.board[at] === state.turn));
  state.mill = [...new Set(formed.flat())];
  if (variant.firstMillWins && formed.length > 0) {
    state.winner = state.turn;
    state.result = 'First mill formed.';
    state.capturePending = false;
    return state;
  }
  state.capturePending = formed.length > 0;
  if (state.capturePending && captureTargets(state).length > 0) return state;
  return completeTurn(state, wasMoving, false);
}

/** Validate and apply one action. The incoming state is never mutated. */
export function applyAction(original: GameState, player: Player, action: GameAction): GameState {
  const variant = getVariant(original);
  if (original.board.length !== variant.points.length || original.stoneIds.length !== variant.points.length ||
      !(['P1', 'P2'] as const).every(side => Number.isInteger(original.placed[side]) && original.placed[side] >= 0 && original.placed[side] <= variant.stones)) {
    throw new Error('The board does not match this game variant.');
  }
  if (player !== 'P1' && player !== 'P2') throw new Error('Unknown player.');
  if (original.winner || original.draw) throw new Error('This game has finished.');
  if (!action || typeof action !== 'object') throw new Error('Invalid action.');
  if (action.type !== 'resign' && player !== original.turn) throw new Error('Wait for your turn.');

  const state: GameState = {
    ...original,
    board: [...original.board],
    stoneIds: [...original.stoneIds],
    placed: { ...original.placed },
    mill: [...original.mill],
    positions: { ...original.positions },
    history: [...original.history],
    revision: original.revision + 1,
  };
  const record = (text: string, kind: MoveEntry['kind']) => {
    state.history.push({ id: state.history.length + 1, player, text, kind });
  };

  if (action.type === 'resign') {
    state.winner = otherPlayer(player);
    state.result = 'Opponent resigned.';
    state.capturePending = false;
    state.mill = [];
    record('Resigned', 'resign');
    return state;
  }

  if (state.capturePending) {
    if (action.type !== 'capture') throw new Error('Capture an opposing stone to finish your turn.');
    if (!validPoint(state, action.at) || !captureTargets(state).includes(action.at)) {
      throw new Error('Choose an opposing stone to capture.');
    }
    state.board[action.at] = null;
    state.stoneIds[action.at] = null;
    record(`Captured ${variant.points[action.at].label}`, 'capture');
    return completeTurn(state, getPhase(original) === 'moving', true);
  }

  if (action.type === 'capture') throw new Error('Form a mill before capturing a stone.');
  if (action.type === 'place') {
    if (getPhase(state) !== 'placing' || state.placed[player] >= variant.stones) throw new Error('All your stones have been placed.');
    if (!validPoint(state, action.to) || state.board[action.to] !== null) throw new Error('Choose an empty point.');
    state.board[action.to] = player;
    state.placed[player] += 1;
    state.stoneIds[action.to] = `${player}-${state.placed[player]}`;
    record(`Placed at ${variant.points[action.to].label}`, 'place');
    return afterStone(state, action.to, false);
  }

  if (action.type === 'move') {
    if (!validPoint(state, action.to) || !legalDestinations(original, action.from).includes(action.to)) {
      throw new Error('Choose one of the highlighted legal destinations.');
    }
    state.board[action.from] = null;
    state.board[action.to] = player;
    state.stoneIds[action.to] = state.stoneIds[action.from];
    state.stoneIds[action.from] = null;
    record(`${variant.points[action.from].label} → ${variant.points[action.to].label}`, 'move');
    return afterStone(state, action.to, true);
  }

  throw new Error('Unknown action.');
}
