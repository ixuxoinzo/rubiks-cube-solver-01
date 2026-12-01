// main.ts — the entry. Reads /input/<id>/cube.txt for the set's ten cubes
// and writes /output/<id>/solution.txt for each.
//
// Strategy: for every cube, run my own Kociemba two-phase solver
// (solver.mjs) and keep the shortest solution over six runs: the cube as
// drawn and its inverse, each in three orientations (cubie.mjs: the cube
// as drawn, turned so R is on top, turned so F is on top). Each run
// searches for shorter solutions until its node budget is spent; the
// budgets are counted nodes, never the wall clock, so two executions
// write the same bytes.
//
// Why the inverse: a solution of the inverse cube, reversed and with
// every move inverted, solves the cube, and the two-phase optimum of a
// cube and of its inverse genuinely differ (the phase-1 depth is the
// same, the phase-2 endpoints are not), so the inverse is a second,
// nearly free draw at a shorter solution. Likewise each orientation
// makes a different pair of faces the solver's "up/down" pair.
//
// A first-solution search (the house baseline's behaviour) is the
// fallback, and every solution is replayed on the cube and checked
// solved before it is written.
//
// Local run on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, invertMove, moveName, ORIENTATIONS } from './cubie.mjs';
import { initTables, solve } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes per run. Ten cubes, six runs each: 60 runs share this
// budget each. Tuned on the practice set so the whole run stays well
// inside the 60-second wall on one CPU (see BUILD-NOTES.md).
const NODES_PER_RUN = 1000000;
// Fallback budget for the first-solution search, which normally answers in
// far fewer nodes than this.
const NODES_FALLBACK = 5000000;

initTables();

for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(text);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);

  // The two targets: the cube, and its inverse (whose solutions, reversed
  // and inverted, solve the cube).
  const targets = [
    { state: cube, invert: false },
    { state: cube.inverse(), invert: true },
  ];

  let best = null;
  for (const t of targets) {
    for (const o of ORIENTATIONS) {
      const rotated = Cube.fromFacelets(o.rot.rotate(t.state.toFacelets()));
      if (rotated === null) throw new Error(`${id}: rotation failed`);
      const { moves } = solve(rotated, {
        maxLength: 22,
        nodes: NODES_PER_RUN,
        first: false,
      });
      if (moves !== null) {
        let sol = moves.map((m) => o.rot.unrotateMove(m));
        if (t.invert) sol = sol.slice().reverse().map(invertMove);
        if (best === null || sol.length < best.length) best = sol;
      }
    }
  }

  if (best === null) {
    // Fallback: the first solution of at most 22 moves, as the house
    // baseline answers. Practically unreachable: the budgeted search
    // above finds one for every cube long before its budget runs out.
    const { moves } = solve(cube, { maxLength: 22, nodes: NODES_FALLBACK, first: true });
    best = moves ?? [];
  }

  // Never write a solution that does not solve the cube. An empty answer
  // is valid format and worth no points; a wrong one is worth no points
  // either, but an empty one at least cannot be a checker surprise.
  if (best.length > 0 && !cube.clone().apply(best).isSolved()) {
    const { moves } = solve(cube, { maxLength: 22, nodes: NODES_FALLBACK, first: true });
    best = moves !== null && cube.clone().apply(moves).isSolved() ? moves : [];
  }

  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
