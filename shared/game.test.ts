import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADJACENCY, MILLS, POINTS, VARIANTS, applyAction, captureTargets, getPhase, getVariant,
  initialGame, legalDestinations, pieceCount,
  type GameState, type Player, type VariantId,
} from './game.ts';

function position(p1: number[], p2: number[], turn: Player = 'P1', variant: VariantId = 'nine'): GameState {
  const state = initialGame(variant);
  const { stones } = getVariant(variant);
  state.placed = { P1: stones, P2: stones };
  state.turn = turn;
  for (const [index, at] of p1.entries()) {
    state.board[at] = 'P1';
    state.stoneIds[at] = `P1-${index + 1}`;
  }
  for (const [index, at] of p2.entries()) {
    state.board[at] = 'P2';
    state.stoneIds[at] = `P2-${index + 1}`;
  }
  return state;
}

test('the board has 24 distinct points, 16 valid mills, and symmetric paths', () => {
  assert.equal(POINTS.length, 24);
  assert.equal(new Set(POINTS.map(point => point.label)).size, 24);
  assert.equal(MILLS.length, 16);
  for (const [from, neighbours] of Object.entries(ADJACENCY)) {
    for (const to of neighbours) assert.ok(ADJACENCY[to].includes(Number(from)));
  }
});

test('placement alternates, is immutable, and rejects occupied/out-of-turn points', () => {
  const original = initialGame();
  const snapshot = structuredClone(original);
  const next = applyAction(original, 'P1', { type: 'place', to: 0 });
  assert.deepEqual(original, snapshot);
  assert.equal(next.turn, 'P2');
  assert.equal(next.placed.P1, 1);
  assert.equal(next.board[0], 'P1');
  assert.equal(next.stoneIds[0], 'P1-1');
  assert.equal(next.revision, 1);
  assert.throws(() => applyAction(next, 'P1', { type: 'place', to: 1 }), /turn/);
  assert.throws(() => applyAction(next, 'P2', { type: 'place', to: 0 }), /empty/);
  for (const to of [-1, 24, 0.5, NaN]) {
    assert.throws(() => applyAction(next, 'P2', { type: 'place', to }), /empty/);
  }
});

test('cosmetic stone identity persists through movement and is cleared on capture', () => {
  const original = position([0, 1, 3, 7], [8, 9, 10, 12]);
  const movingId = original.stoneIds[3];
  const capturedId = original.stoneIds[8];
  let state = applyAction(original, 'P1', { type: 'move', from: 3, to: 2 });
  assert.equal(state.stoneIds[2], movingId);
  assert.equal(state.stoneIds[3], null);
  assert.equal(original.stoneIds[3], movingId);
  assert.equal(original.stoneIds[2], null);
  state = applyAction(state, 'P1', { type: 'capture', at: 8 });
  assert.equal(state.stoneIds[8], null);
  assert.equal(state.stoneIds.includes(capturedId), false);
  assert.equal(state.stoneIds[2], movingId);
});

test('a mill retains the turn until one capture, and reserves prevent an early win', () => {
  let state = initialGame();
  for (const to of [0, 8, 1, 9, 2]) {
    state = applyAction(state, state.turn, { type: 'place', to });
  }
  assert.equal(state.turn, 'P1');
  assert.equal(state.capturePending, true);
  assert.deepEqual(state.mill, [0, 1, 2]);
  assert.throws(() => applyAction(state, 'P1', { type: 'place', to: 3 }), /Capture/);
  state = applyAction(state, 'P1', { type: 'capture', at: 8 });
  assert.equal(state.capturePending, false);
  assert.equal(state.turn, 'P2');
  assert.equal(pieceCount(state, 'P2'), 1);
  assert.equal(state.winner, null);
  assert.equal(getPhase(state), 'placing');
  assert.throws(() => applyAction(state, 'P2', { type: 'capture', at: 0 }), /mill/);
});

test('any opposing stone can be captured, including one in a mill while others are outside', () => {
  let state = position([0, 1, 3, 7], [8, 9, 10, 12]);
  state = applyAction(state, 'P1', { type: 'move', from: 3, to: 2 });
  assert.deepEqual(captureTargets(state), [8, 9, 10, 12]);
  assert.throws(() => applyAction(state, 'P1', { type: 'capture', at: 0 }), /opposing stone/);
  state = applyAction(state, 'P1', { type: 'capture', at: 8 });
  assert.equal(state.board[8], null);
  assert.equal(state.board[12], 'P2');
  assert.equal(pieceCount(state, 'P2'), 3);
  assert.equal(state.winner, null);
});

test('any opposing stone can be taken when all are in mills', () => {
  let state = position([0, 1, 3, 7], [8, 9, 10]);
  state = applyAction(state, 'P1', { type: 'move', from: 3, to: 2 });
  assert.deepEqual(captureTargets(state), [8, 9, 10]);
  state = applyAction(state, 'P1', { type: 'capture', at: 9 });
  assert.equal(state.winner, 'P1');
  assert.match(state.result ?? '', /fewer than three/);
});

test('forming two mills at once still earns exactly one capture', () => {
  let state = position([0, 1, 3, 4], [8, 9, 10, 12]);
  state.placed.P1 = 8;
  state = applyAction(state, 'P1', { type: 'place', to: 2 });
  assert.deepEqual([...state.mill].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  state = applyAction(state, 'P1', { type: 'capture', at: 12 });
  assert.equal(state.capturePending, false);
  assert.equal(state.turn, 'P2');
  assert.throws(() => applyAction(state, 'P1', { type: 'capture', at: 8 }), /turn/);
});

test('movement requires all reserves placed and follows a line even with three stones', () => {
  const three = position([0, 8, 16], [2, 4, 6, 10]);
  assert.deepEqual(legalDestinations(three, 0), [1, 7]);
  assert.throws(() => applyAction(three, 'P1', { type: 'move', from: 0, to: 20 }), /legal destinations/);
  assert.throws(() => applyAction(three, 'P1', { type: 'move', from: 2, to: 3 }), /legal destinations/);
  const reserve = { ...three, placed: { P1: 8, P2: 9 } };
  assert.deepEqual(legalDestinations(reserve, 0), []);
  assert.throws(() => applyAction(reserve, 'P1', { type: 'move', from: 0, to: 1 }), /legal destinations/);
  assert.equal(applyAction(three, 'P1', { type: 'move', from: 0, to: 1 }).board[1], 'P1');
});

test('a blocked opponent is skipped instead of losing, with unique history IDs', () => {
  let state = position([1, 3, 5, 7, 8], [0, 2, 4, 6]);
  state = applyAction(state, 'P1', { type: 'move', from: 8, to: 9 });
  assert.equal(state.turn, 'P1');
  assert.equal(state.winner, null);
  assert.equal(state.draw, false);
  assert.equal(state.history.at(-1)?.kind, 'skip');
  assert.equal(state.history.at(-1)?.player, 'P2');
  assert.equal(state.quietTurns, 1);
  state = applyAction(state, 'P1', { type: 'move', from: 9, to: 8 });
  assert.equal(state.revision, 2);
  assert.equal(state.quietTurns, 2);
  assert.deepEqual(state.history.map(entry => entry.id), [1, 2, 3, 4]);
});

test('the last placement must finish its capture before any automatic skip', () => {
  let state = position([0, 2, 4, 6], [1, 3, 5, 7, 9], 'P2');
  state.placed.P2 = 8;
  state = applyAction(state, 'P2', { type: 'place', to: 17 });
  assert.equal(getPhase(state), 'moving');
  assert.equal(state.capturePending, true);
  assert.equal(state.turn, 'P2');
  assert.equal(state.history.some(entry => entry.kind === 'skip'), false);
  state = applyAction(state, 'P2', { type: 'capture', at: 0 });
  assert.equal(state.history.at(-1)?.kind, 'skip');
  assert.equal(state.turn, 'P2');
  assert.equal(pieceCount(state, 'P1'), 3);
  assert.equal(state.winner, null);
  assert.equal(state.quietTurns, 0);
});

test('piece depletion is detected after the last reserve is placed', () => {
  let state = position([0, 1, 2], [8], 'P2');
  state.placed.P2 = 8;
  state = applyAction(state, 'P2', { type: 'place', to: 9 });
  assert.equal(state.winner, 'P1');
  assert.equal(pieceCount(state, 'P2'), 2);
});

test('capturing the last opposing stone is also a win', () => {
  let state = position([0, 1, 2], [8]);
  state.capturePending = true;
  state.mill = [0, 1, 2];
  state = applyAction(state, 'P1', { type: 'capture', at: 8 });
  assert.equal(pieceCount(state, 'P2'), 0);
  assert.equal(state.winner, 'P1');
});

test('repeated positions do not automatically end the game', () => {
  let state = position([1, 3, 5, 7, 8], [0, 2, 4, 6]);
  for (let index = 0; index < 10; index += 1) {
    const from = index % 2 === 0 ? 8 : 9;
    state = applyAction(state, 'P1', { type: 'move', from, to: from === 8 ? 9 : 8 });
    assert.equal(state.turn, 'P1');
    assert.equal(state.draw, false);
    assert.equal(state.winner, null);
  }
  assert.ok(Object.values(state.positions).some(count => count >= 3));
  assert.equal(state.result, null);
});

test('fifty quiet movement turns do not end the game, while a capture resets the count', () => {
  const quiet = position([0, 8, 16], [2, 4, 6, 10]);
  quiet.quietTurns = 49;
  const ongoing = applyAction(quiet, 'P1', { type: 'move', from: 0, to: 1 });
  assert.equal(ongoing.quietTurns, 50);
  assert.equal(ongoing.draw, false);
  assert.equal(ongoing.winner, null);
  assert.equal(ongoing.result, null);

  const capture = position([0, 1, 3, 7], [8, 9, 10, 12]);
  capture.quietTurns = 49;
  let state = applyAction(capture, 'P1', { type: 'move', from: 3, to: 2 });
  assert.equal(state.draw, false);
  state = applyAction(state, 'P1', { type: 'capture', at: 12 });
  assert.equal(state.quietTurns, 0);
  assert.equal(state.draw, false);
});

test('the connected board always leaves a move for at least one player at legal occupancy', () => {
  const visited = new Set<number>([0]);
  const queue = [0];
  for (let index = 0; index < queue.length; index += 1) {
    for (const neighbour of ADJACENCY[queue[index]]) {
      if (!visited.has(neighbour)) {
        visited.add(neighbour);
        queue.push(neighbour);
      }
    }
  }
  assert.equal(visited.size, 24, 'all points belong to one connected graph');

  // A nonempty proper subset of a connected graph has an occupied-empty boundary.
  // Sample up to the legal maximum of nine stones per player as a regression check.
  let seed = 0x5a9e;
  const random = (limit: number) => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed % limit;
  };
  for (let sample = 0; sample < 500; sample += 1) {
    const points = POINTS.map(point => point.id);
    for (let index = points.length - 1; index > 0; index -= 1) {
      const other = random(index + 1);
      [points[index], points[other]] = [points[other], points[index]];
    }
    const state = initialGame();
    const occupiedCount = 1 + random(18);
    for (let index = 0; index < occupiedCount; index += 1) {
      state.board[points[index]] = index % 2 === 0 ? 'P1' : 'P2';
    }
    assert.ok(pieceCount(state, 'P1') <= 9 && pieceCount(state, 'P2') <= 9);
    assert.ok(points.some(at => state.board[at] !== null &&
      ADJACENCY[at].some(to => state.board[to] === null)));
  }
});

test('either player can resign, including while waiting, and completed games reject actions', () => {
  const state = applyAction(initialGame(), 'P2', { type: 'resign' });
  assert.equal(state.winner, 'P1');
  assert.equal(state.history.at(-1)?.kind, 'resign');
  assert.throws(() => applyAction(state, 'P1', { type: 'place', to: 0 }), /finished/);
  assert.deepEqual(legalDestinations(state, 0), []);
  assert.deepEqual(captureTargets(state), []);
});

test('four variants have the correct reserves, board graphs, mills, and selected Sare Bhare rules', () => {
  assert.deepEqual(VARIANTS.map(variant => variant.id), ['three', 'six', 'nine', 'twelve']);
  const expected: Record<VariantId, [number, number, number, number]> = {
    three: [3, 9, 8, 16], six: [6, 16, 8, 20], nine: [9, 24, 16, 32], twelve: [12, 24, 20, 40],
  };
  for (const variant of VARIANTS) {
    const [stones, points, mills, edges] = expected[variant.id];
    assert.equal(variant.stones, stones);
    assert.equal(variant.points.length, points);
    assert.equal(variant.mills.length, mills);
    assert.equal(new Set(variant.points.map(point => point.label)).size, points);
    assert.equal(Object.values(variant.adjacency).flat().length / 2, edges);
    for (const point of variant.points) {
      assert.equal(variant.points[point.id], point);
      for (const neighbour of variant.adjacency[point.id]) {
        assert.ok(neighbour >= 0 && neighbour < points);
        assert.ok(variant.adjacency[neighbour].includes(point.id));
      }
    }
    for (const mill of variant.mills) {
      assert.equal(new Set(mill).size, 3);
      assert.ok(variant.adjacency[mill[0]].includes(mill[1]));
      assert.ok(variant.adjacency[mill[1]].includes(mill[2]));
    }
    const state = initialGame(variant.id);
    assert.equal(state.variant, variant.id);
    assert.equal(state.board.length, points);
    assert.equal(state.stoneIds.length, points);
    assert.equal(getVariant(state), variant);
    assert.equal(variant.flying, false);
    assert.equal(variant.protectMills, false);
    assert.equal(variant.blocked, 'skip');
    assert.equal(variant.firstMillWins, variant.id === 'three');
    assert.equal(variant.fullBoardDraw, variant.id === 'twelve');
  }
  assert.equal(initialGame().variant, 'nine');
  assert.equal(getVariant('nine').points, POINTS);
  assert.equal(getVariant('nine').adjacency, ADJACENCY);
  assert.equal(getVariant('nine').mills, MILLS);
});

test('Three wins immediately on the first placement mill without capturing', () => {
  for (const moves of [[0, 3, 1, 4, 2], [0, 1, 4, 2, 8]]) {
    let state = initialGame('three');
    for (const to of moves) state = applyAction(state, state.turn, { type: 'place', to });
    assert.equal(state.winner, 'P1');
    assert.equal(state.capturePending, false);
    assert.equal(pieceCount(state, 'P2'), 2);
    assert.equal(state.history.some(move => move.kind === 'capture'), false);
    assert.equal(state.mill.length, 3);
    assert.match(state.result ?? '', /First mill/);
    assert.throws(() => applyAction(state, 'P1', { type: 'capture', at: 3 }), /finished/);
  }
});

test('Three moves only along lines after six placements and a moved mill wins', () => {
  const before = position([0, 1, 5], [3, 6, 7], 'P1', 'three');
  assert.equal(getPhase(before), 'moving');
  assert.deepEqual(legalDestinations(before, 0), [4]);
  assert.throws(() => applyAction(before, 'P1', { type: 'move', from: 0, to: 8 }), /legal destinations/);
  const id = before.stoneIds[5];
  const state = applyAction(before, 'P1', { type: 'move', from: 5, to: 2 });
  assert.equal(state.winner, 'P1');
  assert.equal(state.capturePending, false);
  assert.equal(state.stoneIds[2], id);
  assert.deepEqual(state.mill, [0, 1, 2]);
});

test('Six changes phase after twelve placements and has no three-point cross-square mills', () => {
  let state = initialGame('six');
  const p1 = [0, 2, 4, 6, 9, 11];
  const p2 = [1, 3, 5, 7, 8, 10];
  for (let at = 0; at < 6; at += 1) {
    state = applyAction(state, 'P1', { type: 'place', to: p1[at] });
    assert.equal(getPhase(state), 'placing');
    state = applyAction(state, 'P2', { type: 'place', to: p2[at] });
    assert.equal(getPhase(state), at === 5 ? 'moving' : 'placing');
  }
  assert.deepEqual(state.placed, { P1: 6, P2: 6 });
  assert.equal(state.stoneIds[11], 'P1-6');
  assert.equal(state.stoneIds[10], 'P2-6');
  assert.equal(state.winner, null);
  assert.equal(state.capturePending, false);
  assert.throws(() => applyAction(state, 'P1', { type: 'place', to: 12 }), /placed/);
  const six = getVariant('six');
  assert.ok(six.adjacency[1].includes(9));
  assert.equal(six.mills.some(mill => mill.includes(1) && mill.includes(9)), false);
  assert.throws(() => applyAction(initialGame('six'), 'P1', { type: 'place', to: 16 }), /empty/);
});

test('Six preserves unrestricted captures and skipped blocked turns', () => {
  let state = position([0, 1, 3, 7], [8, 9, 10, 12], 'P1', 'six');
  state = applyAction(state, 'P1', { type: 'move', from: 3, to: 2 });
  assert.deepEqual(captureTargets(state), [8, 9, 10, 12]);
  state = applyAction(state, 'P1', { type: 'capture', at: 8 });
  assert.equal(state.board[8], null);
  assert.equal(state.winner, null);

  const blocked = position([1, 3, 5, 7, 8], [0, 2, 4, 6], 'P1', 'six');
  const skipped = applyAction(blocked, 'P1', { type: 'move', from: 8, to: 9 });
  assert.equal(skipped.turn, 'P1');
  assert.equal(skipped.winner, null);
  assert.equal(skipped.history.at(-1)?.kind, 'skip');
});

test('Twelve adds corner paths and diagonal mills, while still forbidding flying', () => {
  let state = position([0, 8, 17], [2, 3, 4], 'P1', 'twelve');
  assert.ok(getVariant(state).adjacency[0].includes(8));
  assert.equal(legalDestinations(state, 0).includes(16), false);
  assert.throws(() => applyAction(state, 'P1', { type: 'move', from: 0, to: 16 }), /legal destinations/);
  state = applyAction(state, 'P1', { type: 'move', from: 17, to: 16 });
  assert.equal(state.capturePending, true);
  assert.deepEqual(state.mill, [0, 8, 16]);
  assert.deepEqual(captureTargets(state), [2, 3, 4]);
  state = applyAction(state, 'P1', { type: 'capture', at: 3 });
  assert.equal(state.winner, 'P1');
  assert.equal(state.draw, false);

  const diagonal = position([0, 1, 3, 7], [2, 4, 6, 10], 'P1', 'twelve');
  assert.equal(applyAction(diagonal, 'P1', { type: 'move', from: 0, to: 8 }).board[8], 'P1');
  const original = position([0, 1, 3, 7], [2, 4, 6, 10]);
  assert.throws(() => applyAction(original, 'P1', { type: 'move', from: 0, to: 8 }), /legal destinations/);
});

test('Twelve can fill the board legally without any mills and draw after placement', () => {
  let state = initialGame('twelve');
  const p1 = [0, 2, 4, 6, 9, 11, 13, 15, 16, 18, 20, 22];
  const p2 = [1, 3, 5, 7, 8, 10, 12, 14, 17, 19, 21, 23];
  for (let at = 0; at < 12; at += 1) {
    state = applyAction(state, 'P1', { type: 'place', to: p1[at] });
    assert.equal(state.capturePending, false);
    state = applyAction(state, 'P2', { type: 'place', to: p2[at] });
    assert.equal(state.capturePending, false);
    assert.equal(state.draw, at === 11);
  }
  assert.deepEqual(state.placed, { P1: 12, P2: 12 });
  assert.equal(state.stoneIds[23], 'P2-12');
  assert.equal(pieceCount(state, 'P1'), 12);
  assert.equal(pieceCount(state, 'P2'), 12);
  assert.equal(state.winner, null);
  assert.match(state.result ?? '', /board is full/);
  assert.equal(state.history.some(move => move.kind === 'skip'), false);
});

test('Twelve resolves the last-placement mill capture before deciding whether the board is full', () => {
  let state = initialGame('twelve');
  const p1 = [1, 2, 3, 5, 6, 8, 9, 11, 12, 13, 16, 20];
  const p2 = [0, 4, 7, 10, 14, 15, 17, 18, 19, 21, 22, 23];
  for (let at = 0; at < 12; at += 1) {
    state = applyAction(state, 'P1', { type: 'place', to: p1[at] });
    assert.equal(state.capturePending, false);
    state = applyAction(state, 'P2', { type: 'place', to: p2[at] });
    assert.equal(state.capturePending, at === 11);
  }
  assert.equal(state.board.every(piece => piece !== null), true);
  assert.equal(state.draw, false);
  assert.equal(state.turn, 'P2');
  assert.deepEqual(state.mill, [7, 15, 23]);
  state = applyAction(state, 'P2', { type: 'capture', at: 1 });
  assert.equal(state.board[1], null);
  assert.equal(state.draw, false);
  assert.equal(state.winner, null);
  assert.equal(state.turn, 'P1');
  assert.equal(getPhase(state), 'moving');
});

test('variant-specific bounds reject mismatched state and actions cannot change the chosen board', () => {
  assert.throws(() => getVariant('unknown' as VariantId), /Unknown game variant/);
  assert.throws(() => initialGame('unknown' as VariantId), /Unknown game variant/);
  const mismatch = { ...initialGame('three'), variant: 'six' as VariantId };
  assert.throws(() => applyAction(mismatch, 'P1', { type: 'place', to: 0 }), /does not match/);
  const state = applyAction(initialGame('six'), 'P1', { type: 'place', to: 0, ...{ variant: 'twelve' } });
  assert.equal(state.variant, 'six');
  assert.equal(state.board.length, 16);
});
