// Nonogram solver: exact line DP + full probing + depth-first search.
// Deterministic: all budgets are counted in line-solve work units, never the clock.
// Reads /input/<id>/puzzle.txt (or $MAKEFUN_INPUT_DIR), writes /output/<id>/solution.txt.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const U = 0, F = 1, E = 2;

// ---- exact line solver -------------------------------------------------
// Given current cells of one line and its clue (block lengths), compute the
// cells forced by *some* consistent placement. Returns false on contradiction,
// else writes the refined line into `out` and returns true.
function solveLine(line: Int8Array, clue: number[], out: Int8Array): boolean {
  const L = line.length, k = clue.length;
  const preE = new Int32Array(L + 1), preF = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    preE[i + 1] = preE[i] + (line[i] === E ? 1 : 0);
    preF[i + 1] = preF[i] + (line[i] === F ? 1 : 0);
  }
  const noE = (a: number, b: number) => preE[b] - preE[a] === 0;
  const noF = (a: number, b: number) => preF[b] - preF[a] === 0;
  const W = L + 1;
  const fwd = new Uint8Array((k + 1) * W);
  for (let i = 0; i <= L; i++) fwd[i] = noF(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W + i - 1] === 1 && line[i - 1] !== F;
      if (!ok) {
        const s = i - len;
        if (s >= 0 && noE(s, i)) {
          ok = j === 1 ? fwd[s] === 1
            : s >= 1 && line[s - 1] !== F && fwd[(j - 1) * W + s - 1] === 1;
        }
      }
      fwd[j * W + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W + L] !== 1) return false;
  const W2 = L + 2;
  const bwd = new Uint8Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noF(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== F && bwd[j * W2 + i + 1] === 1;
      if (!ok) {
        const e = i + len;
        if (e <= L && noE(i, e)) {
          ok = j === k - 1 ? bwd[k * W2 + e] === 1
            : e < L && line[e] !== F && bwd[(j + 1) * W2 + e + 1] === 1;
        }
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }
  const canE = new Uint8Array(L);
  const mark = new Int32Array(L + 1);
  for (let c = 0; c < L; c++) {
    if (line[c] === F) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W + c] === 1 && bwd[j * W2 + c + 1] === 1) { canE[c] = 1; break; }
    }
  }
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (!noE(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1
        : s >= 1 && line[s - 1] !== F && fwd[j * W + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? bwd[k * W2 + e] === 1
        : e < L && line[e] !== F && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      mark[s]++; mark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += mark[c];
    const f = run > 0, e = canE[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? U : f ? F : E;
  }
  return true;
}

// ---- puzzle ------------------------------------------------------------
interface Puzzle { w: number; h: number; rows: number[][]; cols: number[][] }

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0]!.split(' ').map(Number) as [number, number];
  const clue = (s: string) => s.trim() === '0' ? [] : s.trim().split(/\s+/).map(Number);
  return {
    w, h,
    rows: lines.slice(1, 1 + h).map(clue),
    cols: lines.slice(1 + h, 1 + h + w).map(clue),
  };
}

// Line solving to a fixed point with a dirty-line queue. Mutates `g`.
// Returns 1 solved, 0 stuck, -1 contradiction. Adds to ctr.work.
function lineSolve(p: Puzzle, g: Int8Array, ctr: { work: number }, cap: number,
                   seedRows?: number[], seedCols?: number[]): number {
  const { w: W, h: H } = p;
  const inR = new Uint8Array(H), inC = new Uint8Array(W);
  const qR: number[] = [], qC: number[] = [];
  if (seedRows && seedCols) {
    for (const y of seedRows) if (!inR[y]) { inR[y] = 1; qR.push(y); }
    for (const x of seedCols) if (!inC[x]) { inC[x] = 1; qC.push(x); }
  } else {
    for (let y = 0; y < H; y++) { inR[y] = 1; qR.push(y); }
    for (let x = 0; x < W; x++) { inC[x] = 1; qC.push(x); }
  }
  const buf = new Int8Array(Math.max(W, H)), out = new Int8Array(Math.max(W, H));
  let ri = 0, ci = 0;
  while (ri < qR.length || ci < qC.length) {
    while (ri < qR.length) {
      const y = qR[ri++]!; inR[y] = 0;
      let unk = 0;
      for (let x = 0; x < W; x++) { const v = g[y * W + x]!; buf[x] = v; if (v === U) unk++; }
      if (unk === 0) continue;
      if (++ctr.work > cap) return 0;
      if (!solveLine(buf.subarray(0, W) as Int8Array, p.rows[y]!, out.subarray(0, W) as Int8Array)) return -1;
      for (let x = 0; x < W; x++) {
        if (out[x] !== buf[x]) {
          g[y * W + x] = out[x]!;
          if (!inC[x]) { inC[x] = 1; qC.push(x); }
        }
      }
    }
    while (ci < qC.length) {
      const x = qC[ci++]!; inC[x] = 0;
      let unk = 0;
      for (let y = 0; y < H; y++) { const v = g[y * W + x]!; buf[y] = v; if (v === U) unk++; }
      if (unk === 0) continue;
      if (++ctr.work > cap) return 0;
      if (!solveLine(buf.subarray(0, H) as Int8Array, p.cols[x]!, out.subarray(0, H) as Int8Array)) return -1;
      for (let y = 0; y < H; y++) {
        if (out[y] !== buf[y]) {
          g[y * W + x] = out[y]!;
          if (!inR[y]) { inR[y] = 1; qR.push(y); }
        }
      }
    }
  }
  for (let i = 0; i < g.length; i++) if (g[i] === U) return 0;
  return verify(p, g) ? 1 : -1;
}

function verify(p: Puzzle, g: Int8Array): boolean {
  const { w: W, h: H } = p;
  const check = (cells: Int8Array, clue: number[]) => {
    let run = 0, idx = 0;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === F) run++;
      else if (run > 0) { if (clue[idx++] !== run) return false; run = 0; }
    }
    if (run > 0) { if (clue[idx++] !== run) return false; }
    return idx === clue.length;
  };
  const line = new Int8Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) line[x] = g[y * W + x]!;
    if (!check(line.subarray(0, W) as Int8Array, p.rows[y]!)) return false;
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) line[y] = g[y * W + x]!;
    if (!check(line.subarray(0, H) as Int8Array, p.cols[x]!)) return false;
  }
  return true;
}

// Trial: copy grid, set one cell, line-solve incrementally.
function trial(p: Puzzle, g: Int8Array, cell: number, val: number,
               ctr: { work: number }, cap: number): { g: Int8Array; s: number } {
  const t = g.slice();
  t[cell] = val;
  const y = (cell / p.w) | 0, x = cell % p.w;
  const s = lineSolve(p, t, ctr, cap, [y], [x]);
  return { g: t, s };
}

// Full probing: for every unknown cell, both values are tried; a value that
// contradicts is ruled out, and cells both trials agree on are fixed.
// Mutates `g`. Returns 1 solved, 0 stuck, -1 contradiction.
function probe(p: Puzzle, g: Int8Array, ctr: { work: number }, cap: number): number {
  let s = lineSolve(p, g, ctr, cap);
  if (s !== 0 || ctr.work > cap) return s;
  let moved = true;
  while (moved) {
    moved = false;
    for (let cell = 0; cell < g.length; cell++) {
      if (g[cell] !== U) continue;
      const a = trial(p, g, cell, F, ctr, cap);
      if (a.s === 1) { g.set(a.g); return 1; }
      const b = trial(p, g, cell, E, ctr, cap);
      if (ctr.work > cap) return 0;
      if (b.s === 1 && a.s === -1) { g.set(b.g); return 1; }
      if (a.s === -1 && b.s === -1) return -1;
      let changed = false;
      if (a.s === -1) { g.set(b.g); changed = true; }
      else if (b.s === -1) { g.set(a.g); changed = true; }
      else {
        for (let i = 0; i < g.length; i++) {
          if (g[i] === U && a.g[i] !== U && a.g[i] === b.g[i]) { g[i] = a.g[i]!; changed = true; }
        }
        if (changed) {
          s = lineSolve(p, g, ctr, cap);
          if (s !== 0) return s;
        }
      }
      if (changed) moved = true;
      if (ctr.work > cap) return 0;
    }
  }
  return 0;
}

// Branch cell: first unknown of the row/column with the fewest unknowns.
function branchCell(p: Puzzle, g: Int8Array): number {
  const { w: W, h: H } = p;
  let best = -1, bestN = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1;
    for (let x = 0; x < W; x++) if (g[y * W + x] === U) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestN) { bestN = n; best = first; }
  }
  for (let x = 0; x < W; x++) {
    let n = 0, first = -1;
    for (let y = 0; y < H; y++) if (g[y * W + x] === U) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestN) { bestN = n; best = first; }
  }
  return best;
}

// Depth-first search; probing at every node when `useProbe`, else line only.
function search(p: Puzzle, g: Int8Array, ctr: { work: number }, cap: number, useProbe: boolean): Int8Array | null {
  const s = useProbe ? probe(p, g, ctr, cap) : lineSolve(p, g, ctr, cap);
  if (s === 1) return g;
  if (s === -1 || ctr.work > cap) return null;
  const cell = branchCell(p, g);
  if (cell < 0) return null;
  for (const v of [F, E]) {
    const t = g.slice();
    t[cell] = v;
    const r = search(p, t, ctr, cap, useProbe);
    if (r) return r;
    if (ctr.work > cap) return null;
  }
  return null;
}

function unknowns(g: Int8Array): number {
  let n = 0;
  for (let i = 0; i < g.length; i++) if (g[i] === U) n++;
  return n;
}

function solvePuzzle(p: Puzzle): Int8Array {
  const cells = p.w * p.h;
  const ctr = { work: 0 };
  const g = new Int8Array(cells);
  lineSolve(p, g, ctr, Infinity);
  const unk = unknowns(g);
  if (unk === 0) return g;
  // Small residue: full probing search cracks it fast.
  // Large residue: line-only search within a bounded work budget.
  const useProbe = unk <= 500;
  const cap = ctr.work + (useProbe ? 150000 : cells * 12);
  const solved = search(p, g.slice(), ctr, cap, useProbe);
  if (solved) return solved;
  return g;
}

// ---- main ---------------------------------------------------------------
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const p = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const g = solvePuzzle(p);
  const lines: string[] = [];
  for (let y = 0; y < p.h; y++) {
    let row = '';
    for (let x = 0; x < p.w; x++) row += g[y * p.w + x] === F ? '#' : '.';
    lines.push(row);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), lines.join('\n') + '\n');
}
