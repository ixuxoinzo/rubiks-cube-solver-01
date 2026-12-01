// solver.mjs — my own Herbert Kociemba two-phase solver.
//
// Phase 1 drives the cube into the subgroup H = <U, D, R2, F2, L2, B2>
// (corners and edges oriented, UD-slice edges in the slice); phase 2 solves
// inside H. Both phases are iterative-deepening depth-first searches guided
// by admissible pruning tables, so the first solution found at a given
// total length is the shortest two-phase solution of that length, and the
// search keeps looking for shorter ones until its node budget is spent.
//
// Coordinates (all read off the cubie model in cubie.mjs):
//   twist  corner orientation, 0..2186 (base 3 of co[0..6])
//   flip   edge orientation, 0..2047 (base 2 of eo[0..10])
//   frtobr UD-slice edges: combination of their 4 positions (0..494) x
//          their order (0..23); 0..11879. slice = frtobr / 24.
//   urftodlf corners URF..DLF: combination of their 6 positions among the
//          8 corner positions x their order; 0..20159
//   urtodf edges UR..DF: combination of their 6 positions x their order;
//          0..20159, but only read inside H, where those edges sit in the
//          8 non-slice positions (see the merge table below)
//   urtoul / ubtodf edges UR..UL / UB..DF: combination of their 3 positions
//          x their order; 0..1319. After phase 1 both are < 336, and the
//          merge table turns the pair into urtodf.
//   parity corner permutation parity, 0..1
//
// Pruning tables (built once, by breadth-first search from solved):
//   sliceTwist  (twist, slice) -> phase-1 depth, 2187 x 495
//   sliceFlip   (flip, slice)  -> phase-1 depth, 2048 x 495
//   sliceCorner (urftodlf, slice-perm, parity) -> phase-2 depth
//   sliceEdge   (urtodf, slice-perm, parity)   -> phase-2 depth
// The search is deterministic: it counts nodes, never the clock.

import { BASIC, Cube } from './cubie.mjs';

// ---------------------------------------------------------------- combinatorics

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function cnk(n, k) {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
}

/** Lehmer code of a sequence that is a permutation of 0..k-1 (as values). */
function lehmerEncode(seq) {
  const k = seq.length;
  const rest = seq.slice().sort((a, b) => a - b);
  let code = 0;
  for (let i = 0; i < k; i++) {
    const d = rest.indexOf(seq[i]);
    code = code * (k - i) + d;
    rest.splice(d, 1);
  }
  return code;
}

/** Inverse of lehmerEncode: the sequence whose code is `code`. */
function lehmerDecode(code, k, base) {
  const rest = [];
  for (let i = 0; i < k; i++) rest.push(base + i);
  const seq = new Array(k);
  let c = code;
  for (let i = 0; i < k; i++) {
    const f = FACT[k - 1 - i];
    const d = (c / f) | 0;
    c = c % f;
    seq[i] = rest.splice(d, 1)[0];
  }
  return seq;
}

/**
 * Combination rank of sorted positions p[0] < ... < p[k-1] (each < n):
 * sum over i of C(p[i], i+1). Rank 0 is positions 0..k-1.
 */
function combRank(pos) {
  let r = 0;
  for (let i = 0; i < pos.length; i++) r += cnk(pos[i], i + 1);
  return r;
}

/** Inverse of combRank: the k positions (sorted) whose rank is `rank`. */
function combUnrank(rank, k, n) {
  const pos = new Array(k);
  let r = rank;
  let x = k - 1;
  for (let j = n - 1; j >= 0; j--) {
    const c = cnk(j, x + 1);
    if (r - c >= 0) {
      pos[x] = j;
      r -= c;
      x--;
      if (x < 0) break;
    }
  }
  return pos;
}

// ---------------------------------------------------------------- coordinates
// Each coordinate has get(cube) and set(cube, index). set() places only the
// cubies the coordinate tracks; every other position holds -1, which the
// move tables propagate correctly because a move only permutes positions.

const twistGet = (cube) => {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + cube.co[i];
  return v;
};
const twistSet = (cube, v) => {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const o = v % 3;
    v = (v / 3) | 0;
    cube.co[i] = o;
    parity += o;
  }
  cube.co[7] = (3 - (parity % 3)) % 3;
  return cube;
};

const flipGet = (cube) => {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + cube.eo[i];
  return v;
};
const flipSet = (cube, v) => {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const o = v % 2;
    v = (v / 2) | 0;
    cube.eo[i] = o;
    parity += o;
  }
  cube.eo[11] = (2 - (parity % 2)) % 2;
  return cube;
};

/**
 * Generic permutation coordinate: track the cubies `lo..hi` of an array
 * (cp of length 8 or ep of length 12). Index = combRank * k! + lehmer,
 * where k = hi - lo + 1.
 */
function permGet(arr, lo, hi, nPos) {
  const k = hi - lo + 1;
  const pos = [];
  const seq = [];
  for (let j = 0; j < nPos; j++) {
    const v = arr[j];
    if (v >= lo && v <= hi) {
      pos.push(j);
      seq.push(v - lo);
    }
  }
  return combRank(pos) * FACT[k] + lehmerEncode(seq);
}

function permSet(arr, lo, hi, nPos, index) {
  const k = hi - lo + 1;
  const b = index % FACT[k];
  const a = (index / FACT[k]) | 0;
  const pos = combUnrank(a, k, nPos);
  const seq = lehmerDecode(b, k, lo);
  for (let j = 0; j < nPos; j++) arr[j] = -1;
  for (let i = 0; i < k; i++) arr[pos[i]] = seq[i];
  return arr;
}

/**
 * The slice coordinate, frtobr = slice * 24 + perm, with the combination
 * ranked FROM THE END: positions are counted from position 11 down, so the
 * solved cube — slice edges at positions 8, 9, 10, 11 — has slice 0 and
 * frtobr 0. That matters: the phase-1 pruning tables are breadth-first
 * searches from index 0, so index 0 must be the solved state, or the
 * "distance" they report is the distance from the wrong cube and the
 * search loses its pruning. (The plain combination rank would put the
 * solved slice at 494; ranking from the end puts it at 0.)
 * perm is the order of the four slice edges by ascending position, as a
 * Lehmer code of their values relative to 8.
 */
const frtobrGet = (cube) => {
  const ep = cube.ep;
  let a = 0;
  let x = 0;
  const our = new Array(4);
  for (let j = 11; j >= 0; j--) {
    const v = ep[j];
    if (v >= 8) {
      a += cnk(11 - j, x + 1);
      our[3 - x] = v - 8;
      x++;
    }
  }
  return a * 24 + lehmerEncode(our);
};
const frtobrSet = (cube, v) => {
  const ep = cube.ep;
  const b = v % 24;
  let a = (v / 24) | 0;
  const our = lehmerDecode(b, 4, 0);
  for (let j = 0; j < 12; j++) ep[j] = -1;
  let x = 3;
  for (let j = 0; j < 12; j++) {
    const c = cnk(11 - j, x + 1);
    if (a - c >= 0) {
      ep[j] = our[3 - x] + 8;
      a -= c;
      x--;
      if (x < 0) break;
    }
  }
  return cube;
};
const urftodlfGet = (cube) => permGet(cube.cp, 0, 5, 8);
const urftodlfSet = (cube, v) => {
  permSet(cube.cp, 0, 5, 8, v);
  return cube;
};
const urtodfGet = (cube) => permGet(cube.ep, 0, 5, 12);
const urtodfSet = (cube, v) => {
  permSet(cube.ep, 0, 5, 12, v);
  return cube;
};
const urtoulGet = (cube) => permGet(cube.ep, 0, 2, 12);
const urtoulSet = (cube, v) => {
  permSet(cube.ep, 0, 2, 12, v);
  return cube;
};
const ubtodfGet = (cube) => permGet(cube.ep, 3, 5, 12);
const ubtodfSet = (cube, v) => {
  permSet(cube.ep, 3, 5, 12, v);
  return cube;
};

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  }
  return s % 2;
};

// ---------------------------------------------------------------- table sizes

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRTOBR = 11880;
const N_SLICE = 495;
const N_URFTODLF = 20160;
const N_URTODF = 20160;
const N_URTOUL = 1320;
const N_UBTODF = 1320;
const N_SLICE2 = 24;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Parity flip of a move: quarter turns of U/D keep parity, the rest flip it. */
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/**
 * The moves allowed after a move of face f: no face twice running, and of
 * opposite faces only U before D, R before L, F before B. `last` 6 means none.
 */
function nextMoves(last, phase2) {
  const out = [];
  const faces = phase2 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
  for (const face of faces) {
    if (last !== 6 && (face === last || face === last - 3)) continue;
    if (phase2) {
      // phase 2: quarter turns only of U and D; half turns of every face.
      if (face === 0 || face === 3) {
        for (const p of [0, 1, 2]) out.push(face * 3 + p);
      } else {
        out.push(face * 3 + 1);
      }
    } else {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return out;
}

const NEXT1 = Array.from({ length: 7 }, (_, last) => Int8Array.from(nextMoves(last, false)));
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(nextMoves(last, true)));

// ---------------------------------------------------------------- tables

const T = {};

/** A move table: table[i * 18 + m] = coordinate after move m from coordinate i. */
function moveTable(isCorner, get, set, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (isCorner) cube.cornerMultiply(BASIC[j]);
        else cube.edgeMultiply(BASIC[j]);
        table[i * 18 + j * 3 + k] = get(cube);
      }
      if (isCorner) cube.cornerMultiply(BASIC[j]);
      else cube.edgeMultiply(BASIC[j]);
    }
  }
  return table;
}

/**
 * Breadth-first pruning table over `size` states: table[i] is the fewest
 * `moves` steps from state 0 to i (255 = unreached). Queue-based, so each
 * state is expanded once.
 */
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let done = 1;
  let depth = 0;
  // The loop ends when the queue runs dry: any state left at 255 is one
  // no move sequence reaches, so the search (which only ever visits
  // reached states) never reads it. Without this guard an unreachable
  // state would spin the depth counter forever.
  while (done < size && head < tail) {
    depth++;
    const levelEnd = tail;
    while (head < levelEnd) {
      const i = queue[head++];
      for (let k = 0; k < moves.length; k++) {
        const j = next(i, moves[k]);
        if (j >= 0 && j < size && table[j] === 255) {
          table[j] = depth;
          queue[tail++] = j;
          done++;
        }
      }
    }
  }
  return table;
}

/** Build every table once. */
export function initTables() {
  if (T.ready) return;
  T.twist = moveTable(true, twistGet, twistSet, N_TWIST);
  T.flip = moveTable(false, flipGet, flipSet, N_FLIP);
  T.frtobr = moveTable(false, frtobrGet, frtobrSet, N_FRTOBR);
  T.urftodlf = moveTable(true, urftodlfGet, urftodlfSet, N_URFTODLF);
  T.urtodf = moveTable(false, urtodfGet, urtodfSet, N_URTODF);
  T.urtoul = moveTable(false, urtoulGet, urtoulSet, N_URTOUL);
  T.ubtodf = moveTable(false, ubtodfGet, ubtodfSet, N_UBTODF);

  // The slice coordinate after a move depends only on the slice before it,
  // never on the order of the slice edges: precompute it once.
  T.sliceMove = new Int16Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++) {
    for (let m = 0; m < 18; m++) {
      T.sliceMove[s * 18 + m] = (T.frtobr[s * 24 * 18 + m] / 24) | 0;
    }
  }
  // Inside H the slice edges sit at positions 8..11, which this ranking
  // calls slice 0, so the slice-perm move is read off the representative
  // frtobr = 0*24 + s = s.
  T.slicePermMove = new Int16Array(N_SLICE2 * 18);
  for (let s = 0; s < N_SLICE2; s++) {
    for (let m = 0; m < 18; m++) {
      T.slicePermMove[s * 18 + m] = T.frtobr[s * 18 + m] % 24;
    }
  }

  // Merge the two 3-edge coordinates into the 6-edge one. After phase 1
  // both are < 336 (all three edges sit in the 8 non-slice positions, whose
  // combination rank is < 56), and -1 marks a colliding pair, which phase 1
  // never produces.
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      urtoulSet(a, x);
      ubtodfSet(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = bad ? -1 : urtodfGet(b);
    }
  }

  const all18 = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return T.twist[twist * 18 + m] * N_SLICE + T.sliceMove[slice * 18 + m];
  });
  T.sliceFlip = pruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return T.flip[flip * 18 + m] * N_SLICE + T.sliceMove[slice * 18 + m];
  });
  // Phase-2 pruning: state = (perm, slice-perm, parity). The slice-perm
  // transition is read off slicePermMove (the in-H representative).
  T.sliceCorner = pruningTable(N_SLICE2 * N_URFTODLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.urftodlf[c * 18 + m] * N_SLICE2 + T.slicePermMove[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceEdge = pruningTable(N_SLICE2 * N_URTODF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.urtodf[c * 18 + m] * N_SLICE2 + T.slicePermMove[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.ready = true;
}

// ---------------------------------------------------------------- the search

/**
 * Solve `cube` (a Cube) with Kociemba two-phase search.
 *
 * {maxLength}: never return a solution longer than this. {nodes}: stop the
 * search after this many search nodes (deterministic: counted, never timed).
 * {first}: stop at the first solution instead of going on for shorter ones.
 * Returns {moves, nodes}: moves is an array of move numbers, or null when
 * nothing fits maxLength within the node budget.
 *
 * How it runs: phase 1 is tried at increasing depths d1 (iterative
 * deepening over the phase-1 depth, not over the total length); every
 * phase-1 endpoint is handed to phase 2, which is tried at increasing
 * depths d2 while d1 + d2 stays under the best length found so far. With
 * first:false the search therefore keeps improving on its best solution
 * until the node budget runs out.
 */
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = flipGet(cube);
  const twist0 = twistGet(cube);
  const frtobr0 = frtobrGet(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = urftodlfGet(cube);
  const urtoul0 = urtoulGet(cube);
  const ubtodf0 = ubtodfGet(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[N_SLICE * flip + slice], T.sliceTwist[N_SLICE * twist + slice]);
  const dist2 = (urtodf, urftodlf, slicePerm, parity) =>
    Math.max(
      T.sliceEdge[(N_SLICE2 * urtodf + slicePerm) * 2 + parity],
      T.sliceCorner[(N_SLICE2 * urftodlf + slicePerm) * 2 + parity],
    );

  // --- Variant 1 scratch (combined): per-depth candidate lists for phase 2.
  const P2_M = Array.from({ length: 32 }, () => new Int8Array(10));
  const P2_D = Array.from({ length: 32 }, () => new Int8Array(10));
  const P2_E = Array.from({ length: 32 }, () => new Int32Array(10));
  const P2_C = Array.from({ length: 32 }, () => new Int32Array(10));
  const P2_F = Array.from({ length: 32 }, () => new Int32Array(10));
  const P2_P = Array.from({ length: 32 }, () => new Int8Array(10));

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last, d2here) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return d2here === 0;
    if (d2here > togo) return false;
    const next = NEXT2[last];
    const mArr = P2_M[depth];
    const dArr = P2_D[depth];
    const eArr = P2_E[depth];
    const cArr = P2_C[depth];
    const fArr = P2_F[depth];
    const pArr = P2_P[depth];
    let n = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const ce = T.urtodf[urtodf * 18 + m];
      const cc = T.urftodlf[urftodlf * 18 + m];
      const cf = T.frtobr[frtobr * 18 + m];
      const cp = PARITY_MOVE[parity][m];
      const cd = dist2(ce, cc, cf % N_SLICE2, cp);
      if (cd > togo - 1) continue;
      let j = n;
      while (j > 0 && dArr[j - 1] > cd) {
        mArr[j] = mArr[j - 1];
        dArr[j] = dArr[j - 1];
        eArr[j] = eArr[j - 1];
        cArr[j] = cArr[j - 1];
        fArr[j] = fArr[j - 1];
        pArr[j] = pArr[j - 1];
        j--;
      }
      mArr[j] = m;
      dArr[j] = cd;
      eArr[j] = ce;
      cArr[j] = cc;
      fArr[j] = cf;
      pArr[j] = cp;
      n++;
    }
    for (let k = 0; k < n; k++) {
      const m = mArr[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, eArr[k], cArr[k], fArr[k], pArr[k], (m / 3) | 0, dArr[k])) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.urftodlf[urftodlf * 18 + m];
      frtobr = T.frtobr[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.urtoul[urtoul * 18 + m];
      ubtodf = T.ubtodf[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return; // colliding partial coordinates: not a phase-1 endpoint
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr % N_SLICE2, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last, d2min)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  // --- Variant 2 scratch: per-depth candidate lists for phase 1.
  const P1_M = Array.from({ length: 32 }, () => new Int8Array(18));
  const P1_D = Array.from({ length: 32 }, () => new Int8Array(18));
  const P1_F = Array.from({ length: 32 }, () => new Int32Array(18));
  const P1_T = Array.from({ length: 32 }, () => new Int32Array(18));
  const P1_S = Array.from({ length: 32 }, () => new Int16Array(18));

  function phase1(depth, togo, flip, twist, slice, last, d1here) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      // At a phase-1 endpoint. Skip it when the last phase-1 move is itself
      // a phase-2 move: that move belongs in phase 2, and the same solution
      // is found from a shorter phase 1.
      if (d1here === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth);
      }
      return;
    }
    if (d1here > togo) return;
    // Variant 2: try phase-1 moves in order of increasing resulting dist1,
    // ties in fixed NEXT1 order (insertion sort is stable). Children whose
    // dist1 already exceeds togo - 1 are skipped without costing a node.
    const next = NEXT1[last];
    const mArr = P1_M[depth];
    const dArr = P1_D[depth];
    const fArr = P1_F[depth];
    const tArr = P1_T[depth];
    const sArr = P1_S[depth];
    let n = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const cf = T.flip[flip * 18 + m];
      const ct = T.twist[twist * 18 + m];
      const cs = T.sliceMove[slice * 18 + m];
      const cd = dist1(cf, ct, cs);
      if (cd > togo - 1) continue;
      let j = n;
      while (j > 0 && dArr[j - 1] > cd) {
        mArr[j] = mArr[j - 1];
        dArr[j] = dArr[j - 1];
        fArr[j] = fArr[j - 1];
        tArr[j] = tArr[j - 1];
        sArr[j] = sArr[j - 1];
        j--;
      }
      mArr[j] = m;
      dArr[j] = cd;
      fArr[j] = cf;
      tArr[j] = ct;
      sArr[j] = cs;
      n++;
    }
    for (let k = 0; k < n; k++) {
      const m = mArr[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, fArr[k], tArr[k], sArr[k], (m / 3) | 0, dArr[k]);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6, dist1(flip0, twist0, slice0));
  }
  return { moves: best, nodes: Math.min(spent, nodes) };
}
