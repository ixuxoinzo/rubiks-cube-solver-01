// cubie.mjs — my own 3x3x3 cubie model for the Rubik's Cube solver entry.
//
// A cube is kept as corner permutation + orientation (cp[8], co[8]) and edge
// permutation + orientation (ep[12], eo[12]), the standard Kociemba cubie
// representation. Corners are numbered URF=0, UFL=1, ULB=2, UBR=3, DFR=4,
// DLF=5, DBL=6, DRB=7; edges UR=0, UF=1, UL=2, UB=3, DR=4, DF=5, DL=6,
// DB=7, FR=8, FL=9, BL=10, BR=11.
//
// The facelet string is Kociemba's order: faces U, R, F, D, L, B, nine
// facelets each, row by row as the face is seen from outside, U up for
// R, F, L and B, F at the bottom of U's picture and F at the top of D's.
// The solved cube is UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB.
//
// A move is a number face*3 + power: power 0 is a clockwise quarter turn
// (as seen looking at the face), 1 a half turn, 2 a counter-clockwise
// quarter turn. The half-turn metric counts each as one move.
//
// This file also provides whole-cube rotations, derived from the facelet
// geometry (each facelet has a 3D position and an outward normal; a rotation
// permutes positions and relabels colours by where the face normals go), so
// the solver can try each of the three axes as its "up" axis.

export const FACES = 'URFDLB';

// ---------------------------------------------------------------- moves
// For each face turn: cp/to lists, for each destination position, which
// source cubie arrives there; co/eo list the orientation twist added at
// each destination position. Written from the cube's geometry: e.g. a
// clockwise U turn (seen from above) sends UBR -> URF -> UFL -> ULB -> UBR
// and UR -> UF -> UL -> UB -> UR, twisting nothing.

const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;

export const BASIC = Object.freeze([
  { // U
    cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // R
    cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR],
    co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // F
    cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB],
    co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR],
    eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  },
  { // D
    cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // L
    cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB],
    co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // B
    cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL],
    co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB],
    eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  },
]);

// ---------------------------------------------------------------- facelets
// facelet index = 9 * face + (row - 1) * 3 + (col - 1), rows/cols 1-based.
// Corner facelets: [U/D facelet, then the other two in clockwise order
// around the corner as seen from outside]; edge facelets: [first, second]
// in the order of the EDGE_COLOR name.

const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], // URF
  [f('U', 7), f('F', 1), f('L', 3)], // UFL
  [f('U', 1), f('L', 1), f('B', 3)], // ULB
  [f('U', 3), f('B', 1), f('R', 3)], // UBR
  [f('D', 3), f('F', 9), f('R', 7)], // DFR
  [f('D', 1), f('L', 9), f('F', 7)], // DLF
  [f('D', 7), f('B', 9), f('L', 7)], // DBL
  [f('D', 9), f('R', 9), f('B', 7)], // DRB
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], // UR
  [f('U', 8), f('F', 2)], // UF
  [f('U', 4), f('L', 2)], // UL
  [f('U', 2), f('B', 2)], // UB
  [f('D', 6), f('R', 8)], // DR
  [f('D', 2), f('F', 8)], // DF
  [f('D', 4), f('L', 8)], // DL
  [f('D', 8), f('B', 8)], // DB
  [f('F', 6), f('R', 4)], // FR
  [f('F', 4), f('L', 6)], // FL
  [f('B', 6), f('L', 4)], // BL
  [f('B', 4), f('R', 6)], // BR
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// ---------------------------------------------------------------- the cube

export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone() {
    return new Cube(this);
  }

  cornerMultiply(m) {
    const cp = new Array(8);
    const co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }

  edgeMultiply(m) {
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  /** Apply move number m (face*3 + power, power 0 quarter, 1 half, 2 counter-quarter). */
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }

  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  /**
   * The inverse cube: undoing this cube. Corners: the corner that sits at
   * position cp[i] goes back to i, untwisting by -co[i]. Edges: the edge
   * at ep[i] goes back to i; an edge flip is its own inverse, so eo rides
   * along unchanged.
   */
  inverse() {
    const c = new Cube();
    for (let i = 0; i < 8; i++) {
      c.cp[this.cp[i]] = i;
      c.co[this.cp[i]] = (3 - this.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      c.ep[this.ep[i]] = i;
      c.eo[this.ep[i]] = this.eo[i];
    }
    return c;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 3; n++) {
        out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
      }
    }
    for (let i = 0; i < 12; i++) {
      for (let n = 0; n < 2; n++) {
        out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
      }
    }
    return out.join('');
  }

  /** The cube a facelet string names, or null when it names no reachable cube. */
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex(
        (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
      );
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** The name of move number m: U, U2, U', R, ... */
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** The move that undoes m: a quarter turn becomes a counter-quarter and vice versa, a half turn stays. */
export const invertMove = (m) => {
  const p = m % 3;
  return m - p + (p === 0 ? 2 : p === 2 ? 0 : 1);
};

/** A move string (moves separated by white space) as move numbers, or null on a bad token. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------- rotations
// Facelet geometry: position of facelet (face, row, col), rows/cols 1-based,
// in units where each coordinate is -1, 0 or 1; x is R, y is U, z is F.
// Verified against the corner/edge facelet tables above: e.g. U row 1 is the
// B side, D row 1 the F side, B col 1 the R side (B is seen from behind).

function faceletPos(face, r, c) {
  switch (face) {
    case 'U': return [c - 2, 1, r - 2];
    case 'D': return [c - 2, -1, 2 - r];
    case 'F': return [c - 2, 2 - r, 1];
    case 'B': return [2 - c, 2 - r, -1];
    case 'R': return [1, 2 - r, 2 - c];
    case 'L': return [-1, 2 - r, c - 2];
    default: throw new Error('bad face ' + face);
  }
}

const FACE_NORMAL = {
  U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0],
};

const key3 = (v) => v[0] + ',' + v[1] + ',' + v[2];

// +90 degree rotations (right-hand rule) about each axis, and their inverses.
const ROT = {
  x: (v) => [v[0], -v[2], v[1]],
  xi: (v) => [v[0], v[2], -v[1]],
  y: (v) => [v[2], v[1], -v[0]],
  yi: (v) => [-v[2], v[1], v[0]],
  z: (v) => [-v[1], v[0], v[2]],
  zi: (v) => [v[1], -v[0], v[2]],
};

const byPosNormal = new Map();
for (let fi = 0; fi < 6; fi++) {
  const face = FACES[fi];
  for (let r = 1; r <= 3; r++) {
    for (let c = 1; c <= 3; c++) {
      byPosNormal.set(key3(faceletPos(face, r, c)) + '|' + key3(FACE_NORMAL[face]), fi * 9 + (r - 1) * 3 + (c - 1));
    }
  }
}

function faceFromNormal(n) {
  for (let fi = 0; fi < 6; fi++) {
    const m = FACE_NORMAL[FACES[fi]];
    if (m[0] === n[0] && m[1] === n[1] && m[2] === n[2]) return FACES[fi];
  }
  throw new Error('no face for normal ' + n);
}

/**
 * Build one whole-cube orientation: `rot` maps a vector by the rotation.
 * rotate(s): the facelet string of the cube turned by `rot`, with colours
 * relabelled so the face that ends up on top is again called U.
 * unrotateMove(m): the move of the original cube that the rotated cube's
 * move m stands for (same power; the face is the one `rot` carries there).
 */
function makeOrientation(rot, rotInv) {
  // perm[i]: where the sticker at facelet i ends up.
  const perm = new Array(54);
  // relabel[c]: what colour c is called after the rotation.
  const relabel = {};
  for (let fi = 0; fi < 6; fi++) {
    const face = FACES[fi];
    relabel[face] = faceFromNormal(rot(FACE_NORMAL[face]));
    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= 3; c++) {
        const i = fi * 9 + (r - 1) * 3 + (c - 1);
        perm[i] = byPosNormal.get(key3(rot(faceletPos(face, r, c))) + '|' + key3(rot(FACE_NORMAL[face])));
      }
    }
  }
  // unrotateFace[f']: the face f of the original cube with rot(n_f) = n_f'.
  const unrotateFace = {};
  for (let fi = 0; fi < 6; fi++) {
    const face = FACES[fi];
    unrotateFace[face] = faceFromNormal(rotInv(FACE_NORMAL[face]));
  }
  // rotateFace[f]: the face f ends up as after the rotation.
  const rotateFace = {};
  for (let fi = 0; fi < 6; fi++) {
    const face = FACES[fi];
    rotateFace[face] = faceFromNormal(rot(FACE_NORMAL[face]));
  }
  return {
    rotate(s) {
      const out = new Array(54);
      for (let i = 0; i < 54; i++) out[perm[i]] = relabel[s[i]];
      return out.join('');
    },
    /** The move of the rotated cube that this cube's move m stands for. */
    rotateMove(m) {
      return FACES.indexOf(rotateFace[FACES[(m / 3) | 0]]) * 3 + (m % 3);
    },
    unrotateMove(m) {
      return FACES.indexOf(unrotateFace[FACES[(m / 3) | 0]]) * 3 + (m % 3);
    },
  };
}

/**
 * The three orientations the solver tries: the cube as drawn, the cube
 * turned so its R face is on top, and the cube turned so its F face is on
 * top. Each makes a different pair of faces the two-phase algorithm's
 * "up/down" pair, so the same cube gets three different solution lengths
 * and the shortest wins.
 */
export const ORIENTATIONS = [
  { name: 'UD', rot: makeOrientation((v) => v, (v) => v) },
  { name: 'RL', rot: makeOrientation(ROT.z, ROT.zi) }, // +90 about F: R -> U
  { name: 'FB', rot: makeOrientation(ROT.xi, ROT.x) }, // -90 about R: F -> U
];
