# Nonogram Solver — make.fun entry

A deterministic nonogram (paint-by-numbers) solver for make.fun's
"Build the best nonogram solver, 2 December 2026" bounty
(`nonogram-solver-01-run-20261202`, $150 in USDC).

`main.ts` (Node 22, no dependencies) answers a whole set of instances in one
run: it reads `/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt`
for each instance (`$MAKEFUN_INPUT_DIR` / `$MAKEFUN_OUTPUT_DIR` override the
paths for local runs).

How it works:

- **Exact line solving** — a forward/backward DP over each row and column
  computes the cells every consistent placement of the clue's blocks agrees
  on, iterated to a fixed point with a dirty-line queue.
- **Probing** — when line solving stalls with a small residue, every unknown
  cell is tried both ways; a value that contradicts is ruled out and cells
  both trials agree on are fixed.
- **Search** — depth-first branching on the most constrained line, with all
  budgets counted in line-solve work units (never the clock), so two runs of
  the program always write byte-identical output.

Local check on the kit's practice set:

```
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed.
