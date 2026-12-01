# BUILD-NOTES — rubiks-cube-solver-01 (29 Nov 2026)

Entry for make.fun bounty `rubiks-cube-solver-01-run-20261129` ($175, closes
2 Dec 2026 12:00 WIB). Built by a Muse subagent session; NOT submitted by
this session (parent handles the GitHub repo + submit). Transcripts are NOT
required for this competition (`transcripts_required: false`,
`min_authored_coverage: 0` in competition.yaml), but all substantive files
were still written with muse.write/muse.edit in this session.

## Judge criteria targeted (from kit RULES.txt + competition.yaml)

- Score per cube: 200 + 800 × min(1, par/moves)², par = scramble length − 2
  (14–16). 1,000 pts needs moves ≤ par. Total = 1,000 × mean, max 1,000,000.
- Reward needs score strictly above the house baseline (make.fun two-phase
  1.0.0: first two-phase solution ≤ 22 moves) AND every instance answered.
- Runtime: `node /bot/main.ts`, Node 22, no network, 1 CPU, 512 MB, 60 s
  wall for all 10 cubes; executed twice, outputs must match byte for byte
  (budget by counted work, never the clock; no clock reads).
- Repo ≤ 1 MiB; everything run must be in the repo.
- No AI judge model is named on the rules page for this bounty: the judge
  is the sealed checker + scorer on drawn instances (metric resolution).
  The rules page itself could not be fetched (browser fetch failed), so the
  kit's RULES.txt / competition.yaml are the criteria source. The kit
  explicitly names min2phase / Cube Explorer / kociemba / cube20 as
  stronger public tools; the entry is scored by the checker, not against
  them.

## House baseline (measured on the practice set)

- Baseline (`baselines/two-phase/main.ts`, first solution ≤ 22 moves):
  lengths 21,22,22,22,22,22,22,22,22,21 → **score 564,967**.
- Baseline runtime ≈ 2 s for all 10 cubes (tables ≈ 1.9 s of it).

## Design

Own implementation of Kociemba two-phase (solver.mjs + cubie.mjs, main.ts).
No solver code copied from the kit baseline or anywhere else; the kit's
files were read to learn the interface, the coordinate definitions and the
scoring, and used as a test oracle (facelet/move equivalence, baseline
score).

- Phase 1 → H = ⟨U,D,R2,F2,L2,B2⟩, phase 2 inside H; both IDA* with
  admissible pruning tables; search keeps improving until its node budget
  is spent (first:false), not first-solution.
- Tables generated at runtime by BFS from solved (move tables + 4 pruning
  tables + 336×336 merge table). Init ≈ 1.9 s.
- Six runs per cube: original + inverse × 3 orientations (UD/RL/FB axes).
  Inverse solutions are reversed + move-inverted. Shortest wins.
- Fallback: first-solution search (maxLength 22). Every solution is
  replayed and checked solved before writing; otherwise empty answer.
- Budgets (counted nodes, deterministic): 6,000,000 nodes per run
  (60 runs), 5,000,000 fallback. Whole practice run ≈ 19 s.

## Bugs found while testing (all fixed in-session)

1. `lehmerDecode` extracted factorial digits from the wrong end
   (least-significant digit assigned to seq[0]). Corrupted every
   permutation coordinate's set() → garbage move tables → phase-1 search
   exploded (first:true solve hung > 3 min on i001). Fixed to divide by
   FACT[k-1-i] from the left. Verified by exhaustive Lehmer/comb
   round-trips and full coordinate set/get round-trips.
2. Slice coordinate ranked from the start, so the solved cube had slice
   494 while the pruning BFS roots at index 0 → dist1(solved) = 9, no
   pruning, search explosion. Fixed by ranking the slice combination
   from the end (solved slice = 0, frtobr(solved) = 0), matching the
   standard convention; slice-perm representative changed accordingly
   (494*24+s → s). dist1(solved) = 0 after the fix.
3. Test-script bug (not in the entry): inverse-move formula `(3-p)%3`
   in a scratch test; entry's `invertMove` is correct.
4. `pruningTable` could spin forever if a state were unreachable
   (`done < size` with an empty queue). Added a queue-exhaustion guard.
   Empirically all four tables complete fully (0 unreached states).

## Verification performed

- Cubie model vs kit oracle (`baselines/two-phase/cube.mjs`): all 18
  single moves + 300 random sequences (≤ 40 moves) — facelets identical;
  fromFacelets/parseMoves round-trips pass.
- Rotations: solved invariant, rot⁴ = identity, 100 random cubes × 3
  orientations: rotated cube solved by forward-rotated inverse scramble,
  un-rotated moves solve the original. 0 failures.
- `Cube.inverse()`: C·C⁻¹ and C⁻¹·C solved on 200 random cubes; double
  inverse is identity. 0 failures.
- Move tables vs direct cube manipulation (200 random cubes × 18 moves):
  twist/flip/frtobr/urftodlf/urtoul/ubt... 0 failures. urtodf checked
  at real phase-1 endpoints via the merge table: 0 failures.
- `solve` first:true reproduces baseline lengths exactly on practice
  (21,22,22,22,22,22,22,22,22,21).
- Full entry on practice set: two runs, byte-identical outputs
  (deterministic ✓), ~19 s per run, all solutions verified solved.

## Results (practice set, kit scorer)

| budget/run | lengths | avg | score | wall |
| ---------- | ------- | --- | ----- | ---- |
| baseline (first ≤22) | 21,22,22,22,22,22,22,22,22,21 | 21.7 | 564,967 | ~2 s |
| 3M × 3 orient, orig only | 16,19,20,20,17,20,20,19,20,20 | 19.1 | 684,838 | ~4 s |
| 3M × 6 runs (orig+inv) | 16,19,18,20,17,20,20,19,20,17 | 18.6 | 711,317 | ~11 s |
| **6M × 6 runs (FINAL)** | **16,19,18,20,17,19,20,19,20,17** | **18.5** | **715,552** | **~19 s** |

Final per-instance points: i001 812,500; i002 698,615; i003 683,951;
i004 592,000; i005 908,651; i006 634,349; i007 592,000; i008 698,615;
i009 712,000; i010 822,837. Passed 1, answered 10/10.

## What was tried and dropped

- Optimal IDA* with h = phase-1 distance: burned 20,000,000 nodes
  without finishing even the depth-12 iteration on i001/i005. The
  phase-1 heuristic alone is far too weak for depth-16 cubes. A winning
  optimal solver would need large pattern databases that do not fit the
  1 MiB repo / 60 s wall. Dropped after the experiment.
- 10M nodes/run: identical lengths to 3M/run on the original-only
  scheme — the two-phase optimum, not the budget, binds past ~6M.
- 24 orientations: rotations about the same axis give an isomorphic
  search (same subgroup H), so only the 3 axes matter. Not added.

## Repo contents (final)

- main.ts (4,003 B), cubie.mjs (13,297 B), solver.mjs (18,571 B),
  README.md (4,969 B), LICENSE (1,066 B, MIT, © 2026 ixuxoinzo),
  BUILD-NOTES.md (this file). Total ≈ 41 KB — far under the 1 MiB cap.

## Blockers / notes for the parent

- browser.open of https://make.fun/c/rubiks-cube-solver-01-run-20261129
  failed (upstream fetch error); the rules page was NOT read directly.
  All criteria come from the kit (RULES.txt, competition.yaml), which
  the task's kit download provided. No AI judge model is named anywhere
  in the kit — scoring is purely the checker metric.
- Do NOT submit from this session; repo creation + submit are the
  parent's job (needs `makefun init` in a fresh repo, GitHub About +
  topic `makefun`, claim file if needed).
- Suggested title for submit: "Two-phase Rubik's Cube solver" (or the
  site's generated name). Entry name in badges: rubiks-cube-solver-01.
- Expected scored-set performance: similar to practice (~700–720k) if
  the draw is similar; the baseline on the scored set should be ~565k.
  The entry beats the baseline by ~150k on practice, so it qualifies
  for a paid place if it ranks in the top 50 and the scored set behaves
  like practice.

## Improvement round (2 Dec 2026 — target: rank 1, not just 900k)

Four builders ran independent experiments on the practice set, each
measured with grade-local (--driver process). Baseline re-verified:
715,552 (lengths 16,19,18,20,17,19,20,19,20,17; avg 18.5; ~21 s CPU).

1. **Budget scaling — dead end.** Diagnostic: at 6M nodes/run all 60
   solve() calls exhaust the budget mid-enumeration of phase-1 depth
   d1=12. 12M/run: identical lengths, 66.9 s wall → grade-local
   TIMEOUT. 15M/run: only i002 19→18 (+5,694), 117.5 s → TIMEOUT.
   3 draws × 20M (original only): 684,838 — worse; breadth (inverse
   draws) beats concentration. Adopted: nothing.
2. **Phase-1 endpoint coverage — nothing.** Per-endpoint phase-2 caps
   (5k–200k) all score exactly 715,552. Diagnostic: phase 1 burns
   ~95% of nodes, phase 2 only ~5% — the premise was wrong. Collecting
   endpoints and sorting by d2min is WORSE (711,317): it starves the
   deepest level and deprioritises the endpoint that yields i006's
   19-move solution. Adopted: nothing.
3. **Move ordering + pruning — ADOPTED (V1+V2 @ 1.5M nodes/run).**
   V1: phase-2 moves ordered by resulting dist2 — no gain alone.
   V2: phase-1 moves ordered by resulting dist1 — the gain, but ONLY
   together with skipping doomed children without costing a counted
   node (ordering alone: no 15-move find; skip alone: no 15-move
   find; both together: i004 finds a 15-move solution at 6M).
   The counted-node budget is a fiction; wall time is the real
   constraint. V3 (extra phase-1 pruning via sliceCorner at non-H
   states) DROPPED: inadmissible (a single move changes it by up to
   7; 27% of sampled moves violate |Δ| ≤ 1).
   V1+V2 scores: 1.5M → **740,829** (lengths 16,17,16,20,17,19,20,
   19,20,17; avg 18.1); 3M → 749,299 (grade-local TIMEOUT locally);
   6M → 775,553 (211 s wall — far over). Adopted 1.5M: grade-local
   passed locally for the builder, and re-verified here by two direct
   runs (byte-identical outputs; lengths as above; total 740,829).
   CPU ~48–52 s per full run locally (baseline ~21 s) — the wall
   margin on the server is the known risk; the local grade-local wall
   is noisy (shared throttled VM) and even the baseline sits near it.
4. **Two-pass allocation (main.ts) — 725,481, NOT adopted (yet).**
   Pass 1: 6 draws × 2M; pass 2: worst-level cubes re-run at 20M with
   a 600M-node ledger → lengths 16,18,18,20,17,19,19,19,20,17
   (+9,929; ~37 s CPU). D30 variant 732,209 rejected (~59 s CPU, no
   margin). The winning draws are not identifiable from cheap runs
   (i002's winner looked worst at 2M), so length-based targeting
   misses the big gains; 30M/draw ceiling is 745,050 at ~105 s CPU.
   A combination test (V1+V2 solver + two-pass, pass 2 at 3M on the
   worst-level cubes) scored 749,299 (i004 20→19, i007 20→19;
   2M pass-2 fallback 745,064) and is deterministic — but at ~79 s
   CPU it TIMED OUT in grade-local locally, so it was NOT adopted
   (the decision rule was: do not rely on server speed). Keep V1+V2
   @ 1.5M (740,829) as the resubmit candidate: grade-local --worktree
   on the repo passed cleanly (exit 0, score 740,829, L1 regrade
   reproduced byte for byte) once CPU contention from the parallel
   combo test ended; the earlier timeouts happened while the combo
   agent was running grade-local at the same time on this shared VM.

## Results after the improvement round (practice set, kit scorer)

| variant | lengths | avg | score | wall/CPU (local) |
| ------- | ------- | --- | ------ | ---------------- |
| baseline (submitted 2 Des 00:41 WIB) | 16,19,18,20,17,19,20,19,20,17 | 18.5 | 715,552 | ~21 s CPU |
| **V1+V2 @ 1M (ADOPTED, in repo)** | **16,17,18,20,17,19,20,19,20,17** | **18.3** | **727,974** | **~35 s/run** |
| V1+V2 @ 1.5M (rejected: wall risk) | 16,17,16,20,17,19,20,19,20,17 | 18.1 | 740,829 | ~47 s/run |
| V1+V2 @ 3M (too slow locally) | 16,17,16,19,17,19,19,19,20,17 | 17.9 | 749,299 | ~93 s wall |
| V1+V2 @ 6M (far over wall) | 16,17,16,15,17,19,19,19,20,17 | 17.6 | 775,553 | 211 s wall |
| two-pass alloc D (baseline solver) | 16,18,18,20,17,19,19,19,20,17 | 18.3 | 725,481 | ~37 s CPU |

Per-instance points (adopted): i001 812.5, i002 822.837, i003 812.5,
i004 592, i005 908.651, i006 634.349, i007 592, i008 698.615,
i009 712, i010 822.837. Gains vs baseline: i002 19→17, i003 18→16.
900,000 needs ~15.5 moves avg — NOT reached; the best verified
ceiling found anywhere is 775,553 (V1+V2 @ 6M, unaffordable on wall).
Honest read: 740,829 is +25,277 over the submitted entry and beats the
house baseline by ~176k, but whether it ranks top-10 — let alone rank 1
— depends on the other entries' unknown scores on the drawn set.

## Parent decision (2 Des ~01:45 WIB) — 1M adopted, NOT 1.5M

Measured single-run wall on this VM, clean CPU: 1.5M = ~47 s/run
(grade-local --worktree 102 s for two executions), 1.25M = ~42 s,
1M = ~35 s. The server allows 60 s for the whole set on unknown
hardware with unknown final cubes. 1.5M's whole +12,855 over 1M comes
from ONE cube (i003 812.5 vs 683.951) — a lottery ticket that costs
~12 s of wall margin; if the server is >27% slower than this VM it
times out and scores 0. 1.25M scores IDENTICAL to 1M (727,974), so the
extra budget buys nothing there. Adopted: **V1+V2 @ 1M = 727,974
(+12,422 over the submitted 715,552), ~35 s/run, ~25 s margin** —
the best score with a safe wall. Per-instance (1M): i001 812.5,
i002 822.837, i003 683.951, i004 592, i005 908.651, i006 634.349,
i007 592, i008 698.615, i009 712, i010 822.837. Resubmitted 2 Des
~01:5x WIB as the final entry before the 12:00 WIB deadline.
