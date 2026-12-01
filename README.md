# rubiks-cube-solver-01

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ixuxoinzo/rubiks-cube-solver-01/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ixuxoinzo/rubiks-cube-solver-01/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

A Rubik's Cube solver for make.fun's "Build the best Rubik's Cube solver" bounty ($175). One program answers all ten cubes of a set in a single run, in the half-turn metric, as short as it can: on the practice set it averages 18.1 moves per cube for a score of 740,829 out of 1,000,000, against the house baseline's 564,967 (21–22 moves per cube).

## How it scores

Each cube is a random 16–18 move scramble, scored against par (scramble length less two, 14–16): a solution earns 200 + 800 × min(1, par / moves)² points, so 1,000 points needs a solution at or under par, 22 moves earns about 524–623. Every point therefore comes from shorter solutions, so the whole entry is built around finding the shortest solution it can, not just any solution.

## Algorithm

Herbert Kociemba's two-phase algorithm, implemented from scratch in this repository (no copied solver code):

- **Phase 1** drives the cube into the subgroup H = ⟨U, D, R2, F2, L2, B2⟩ (corners and edges oriented, UD-slice edges in the slice); **phase 2** solves inside H. Both phases are iterative-deepening depth-first searches guided by admissible pruning tables, so the search keeps improving on its best solution until its node budget is spent.
- **Coordinates**: corner orientation (2,187), edge orientation (2,048), UD-slice edges (11,880), corner permutation URF–DLF (20,160), edge permutation UR–DF (20,160), the two 3-edge halves (1,320 each, merged into UR–DF at each phase-1 endpoint), and corner parity. All move tables and pruning tables are generated at run time by breadth-first search from the solved state — nothing is shipped as data.
- **Six draws per cube**: the cube as drawn and its inverse, each in three orientations (U, R, F on top). A solution of the inverse cube, reversed with every move inverted, solves the cube, and the two-phase optimum of a cube and of its inverse genuinely differ, so the inverse is a second draw at a shorter solution; each orientation makes a different pair of faces the solver's up/down pair. The shortest of the six wins.
- **Deterministic budgets**: every search is cut off by counted nodes, never by the wall clock, so two executions write byte-identical answers. A first-solution search (the house baseline's behaviour) is the fallback, and every solution is replayed on the cube and checked solved before it is written.

## Files

- `main.ts` — the entry: reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`.
- `cubie.mjs` — the cubie model (corner/edge permutation and orientation), facelet conversion, whole-cube rotations, and move inversion.
- `solver.mjs` — coordinates, move and pruning tables, and the two-phase search.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, no dependencies, no network. Whole run on the practice set: about 50 seconds of CPU time on one core (wall time varies with machine load), inside the 60-second wall; repository about 50 KB, well inside the 1 MiB cap.

## Practice-set results

| cube | scramble | par | moves | points |
| ---- | -------- | --- | ----- | ------ |
| i001 | 16 | 14 | 16 | 812,500 |
| i002 | 17 | 15 | 17 | 822,837 |
| i003 | 16 | 14 | 16 | 812,500 |
| i004 | 16 | 14 | 20 | 592,000 |
| i005 | 18 | 16 | 17 | 908,651 |
| i006 | 16 | 14 | 19 | 634,349 |
| i007 | 16 | 14 | 20 | 592,000 |
| i008 | 17 | 15 | 19 | 698,615 |
| i009 | 18 | 16 | 20 | 712,000 |
| i010 | 17 | 15 | 17 | 822,837 |

Score **740,829**, all ten answered. House baseline (two-phase, first solution ≤ 22 moves) scores 564,967 on the same set.

## What was tried and dropped

- **Optimal IDA\* search** (heuristic: phase-1 distance only): burned 20M nodes without finishing even the depth-12 iteration on a practice cube. The phase-1 heuristic alone is far too weak for depth-16 cubes; a winning optimal solver would need large pattern databases that do not fit this contest's 1 MiB repository and 60-second wall. Dropped.
- **Bigger node budgets (plain search)**: 3M nodes per run scores 711,317; 6M scores 715,552; 10M per run was identical to 3M on the original-only scheme. The two-phase optimum, not the budget, is the binding constraint past ~6M nodes.
- **Move ordering (adopted, 2 Dec 2026)**: phase-1 moves ordered by resulting phase-1 distance and phase-2 moves by resulting phase-2 distance, with doomed children skipped without costing a counted node — 1.5M nodes per run scores 740,829 (18.1 moves avg). Bigger budgets with this search: 3M scores 749,299 but exceeds the local 60 s wall; 6M scores 775,553 at 211 s wall. The wall, not the node budget, is now the binding constraint. See BUILD-NOTES.md for the full experiment round.
