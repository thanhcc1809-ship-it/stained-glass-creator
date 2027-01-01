export type Pt = [number, number];
export interface Blueprint { name: string; difficulty: string; nodes: Record<string, Pt>; edges: Record<string, { a: string; b: string; c?: Pt[] }>; pieces: { id: string; role: string; edges: string[] }[]; decor?: Pt[][]; loops?: string[]; notes?: string[] }
export interface Issue { level: 'FAIL' | 'WARNING'; text: string }

const isPt = (p: any): p is Pt => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
export function isBlueprint(b: any): b is Blueprint {
  return !!b?.nodes && !!b.edges && Array.isArray(b.pieces) && b.pieces.length > 0 &&
    Object.values(b.nodes).every(isPt) &&
    Object.values<any>(b.edges).every(e => b.nodes[e?.a] && b.nodes[e.b] && (e.c ?? []).length <= 2 && (e.c ?? []).every(isPt)) &&
    b.pieces.every((p: any) => Array.isArray(p.edges) && p.edges.length > 1 && p.edges.every((id: string) => b.edges[id])) &&
    (b.decor ?? []).every((d: any) => Array.isArray(d) && d.length >= 2 && d.length <= 4 && d.every(isPt)) &&
    (b.loops ?? []).every((n: string) => b.nodes[n]);
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const points = (b: Blueprint, id: string): Pt[] => { const e = b.edges[id]; return [b.nodes[e.a], ...(e.c ?? []), b.nodes[e.b]]; };
function sample(p: Pt[], n = 16): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    let q = p;
    while (q.length > 1) q = q.slice(1).map((v, k): Pt => [q[k][0] + (v[0] - q[k][0]) * i / n, q[k][1] + (v[1] - q[k][1]) * i / n]);
    return q[0];
  });
}
// Returns the closed polygon for an ordered edge list, or null if it does not close.
export function ring(b: Blueprint, ids: string[]): Pt[] | null {
  for (const first of [b.edges[ids[0]].a, b.edges[ids[0]].b]) {
    let at = first; const out: Pt[] = []; let ok = true;
    for (const id of ids) {
      const e = b.edges[id], s = sample(points(b, id));
      if (e.a === at) { at = e.b; } else if (e.b === at) { at = e.a; s.reverse(); } else { ok = false; break; }
      out.push(...s.slice(0, -1));
    }
    if (ok && at === first) return out;
  }
  return null;
}
export const area = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const c = p[(i + 1) % p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0)) / 2;
const side = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => side(a, b, c) * side(a, b, d) < -1e-6 && side(c, d, a) * side(c, d, b) < -1e-6;

export function bounds(b: Blueprint) {
  const all = [...Object.keys(b.edges).flatMap(id => sample(points(b, id))), ...(b.decor ?? []).flatMap(d => sample(d)),
    ...(b.loops ?? []).flatMap((n): Pt[] => { const [x, y] = b.nodes[n]; return [[x - 22, y - 36], [x + 22, y]]; })];
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x = Math.min(...xs) - 8, y = Math.min(...ys) - 8;
  return { x, y, w: Math.max(...xs) + 8 - x, h: Math.max(...ys) + 8 - y };
}
// A4 placement in mm: requested height, limited to the 186 x 273 printable area.
export function layout(w: number, h: number, heightMm: number) {
  const k = Math.min(heightMm / h, 186 / w, 273 / h);
  return { k, width: w * k, height: h * k, x: (210 - w * k) / 2, y: (297 - h * k) / 2 };
}
export const difficulty = (n: number) => n <= 15 ? 'Beginner' : n <= 30 ? 'Beginner+' : n <= 60 ? 'Intermediate' : 'Intermediate+';

export function audit(b: Blueprint, heightMm: number, lineMm: number) {
  const issues: Issue[] = [], add = (level: Issue['level'], text: string) => issues.push({ level, text });
  const box = bounds(b), { k } = layout(box.w, box.h, heightMm);
  const use: Record<string, number> = {}; const areas: number[] = []; let narrow = 0, sharp = 0, small = 0, open = 0, cross = 0;
  b.pieces.forEach(p => p.edges.forEach(e => use[e] = (use[e] ?? 0) + 1));
  for (const p of b.pieces) {
    const r = ring(b, p.edges);
    if (!r) { open++; add('FAIL', `${p.id}: boundary is not closed.`); continue; }
    const a = area(r) * k * k; areas.push(a);
    if (a < 150) add('FAIL', `${p.id}: too small to cut (${a.toFixed(0)} mm²).`);
    else if (a < 500) { small++; add('WARNING', `${p.id}: small piece (${a.toFixed(0)} mm²).`); }
    const n = r.length, len = r.map((v, i) => dist(v, r[(i + 1) % n])), total = len.reduce((s, v) => s + v, 0);
    const along = len.map((_, i) => len.slice(0, i).reduce((s, v) => s + v, 0));
    if (r.some((v, i) => r.some((w, j) => { const d = dist(v, w), gap = Math.abs(along[i] - along[j]); return j > i && d * k < 10 && Math.min(gap, total - gap) > Math.max(3 * d, 20 / k); }))) { narrow++; add('WARNING', `${p.id}: has a section narrower than 10 mm.`); }
    for (let i = 0; i < n; i += 1) {
      const v = r[i], u = r[(i - 2 + n) % n], w = r[(i + 2) % n];
      const cos = ((u[0] - v[0]) * (w[0] - v[0]) + (u[1] - v[1]) * (w[1] - v[1])) / (dist(u, v) * dist(w, v) || 1);
      if (cos > 0.87) { sharp++; add('WARNING', `${p.id}: corner sharper than 30°.`); break; }
    }
    if (r.some((v, i) => r.some((w, j) => j > i + 1 && crosses(v, r[(i + 1) % n], w, r[(j + 1) % n])))) { cross++; add('FAIL', `${p.id}: boundary crosses itself.`); }
  }
  const ids = Object.keys(b.edges), lines = ids.map(id => sample(points(b, id)));
  ids.forEach((id, i) => {
    if (!use[id]) add('FAIL', `Line ${id} separates no glass piece.`);
    if (use[id] > 2) add('FAIL', `Line ${id} is shared by more than two pieces.`);
    for (let j = i + 1; j < ids.length; j++)
      if (lines[i].slice(1).some((v, x) => lines[j].slice(1).some((w, y) => crosses(lines[i][x], v, lines[j][y], w)))) { cross++; add('FAIL', `Lines ${id} and ${ids[j]} cross without a junction.`); }
  });
  const outer = ids.filter(id => use[id] === 1);
  const left = [...outer]; const loop: string[] = left.splice(0, 1);
  let end = loop.length ? b.edges[loop[0]].b : '';
  while (left.length) {
    const i = left.findIndex(id => b.edges[id].a === end || b.edges[id].b === end);
    if (i < 0) break;
    const [id] = left.splice(i, 1); loop.push(id); end = b.edges[id].a === end ? b.edges[id].b : b.edges[id].a;
  }
  const edge = loop.length && !left.length ? ring(b, loop) : null;
  if (!edge) add('FAIL', 'Outer contour is not one closed loop.');
  else if (!open && Math.abs(areas.reduce((s, v) => s + v, 0) - area(edge) * k * k) > area(edge) * k * k * 0.01) add('FAIL', 'Pieces overlap or leave gaps.');
  const seen = new Set([0]);
  for (const i of seen) b.pieces.forEach((p, j) => { if (p.edges.some(e => b.pieces[i].edges.includes(e))) seen.add(j); });
  const joined = seen.size === b.pieces.length;
  if (!joined) add('FAIL', 'Some pieces are not joined by a solder line.');
  if (!b.loops?.length) add('WARNING', 'No hanging loop.');
  else if (b.loops.some(n => !outer.some(id => b.edges[id].a === n || b.edges[id].b === n))) add('FAIL', 'Hanging loop is not on the outer contour.');
  if (box.x < -10 || box.y < -45 || box.x + box.w > 810 || box.y + box.h > 1110) add('FAIL', 'Geometry leaves the drawing area.');
  const fails = issues.filter(i => i.level === 'FAIL').length, warns = issues.length - fails;
  const sorted = [...areas].sort((x, y) => x - y), med = sorted[sorted.length >> 1] || 1;
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  return { issues, narrow, sharp, small, open, cross, status: fails ? 'FAIL' : warns ? 'WARNING' : 'PASS',
    scores: { feasibility: clamp(100 - fails * 30 - warns * 7), distribution: clamp(40 + 120 * (sorted[0] || 0) / med), lines: clamp(100 - cross * 30 - sharp * 8), structure: clamp(edge && joined ? 100 - narrow * 10 : 30), print: lineMm >= 0.6 ? 100 : 60 } };
}
export type Audit = ReturnType<typeof audit>;
export function weighted(s: Audit['scores'], aesthetic: number, originality: number) {
  return Math.round(aesthetic * .15 + originality * .15 + s.feasibility * .25 + s.distribution * .15 + s.lines * .15 + s.structure * .1 + s.print * .05);
}
// Only numbers reach the markup, so AI text cannot inject anything.
export function toSvg(b: Blueprint, heightMm: number, lineMm: number) {
  const box = bounds(b), { k, width, height } = layout(box.w, box.h, heightMm), sw = lineMm / k;
  const path = (p: Pt[]) => `<path d="M${p[0].join(' ')}${p.length === 2 ? 'L' : p.length === 3 ? 'Q' : 'C'}${p.slice(1).flat().join(' ')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="${box.x} ${box.y} ${box.w} ${box.h}"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#fff"/><g fill="none" stroke="#000" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${Object.keys(b.edges).map(id => path(points(b, id))).join('')}${(b.loops ?? []).map(n => `<circle cx="${b.nodes[n][0]}" cy="${b.nodes[n][1] - 14}" r="14"/>`).join('')}<g stroke-width="${sw / 2}">${(b.decor ?? []).map(path).join('')}</g></g></svg>`;
}
export const DEMO: Blueprint = { name: 'DEMO: faceted diamond (hand-made, not AI)', difficulty: 'Beginner',
  nodes: { t: [400, 100], r: [700, 550], b: [400, 1000], l: [100, 550], c: [400, 550] },
  edges: { tr: { a: 't', b: 'r', c: [[620, 270]] }, rb: { a: 'r', b: 'b', c: [[620, 830]] }, bl: { a: 'b', b: 'l', c: [[180, 830]] }, lt: { a: 'l', b: 't', c: [[180, 270]] }, ct: { a: 'c', b: 't' }, cr: { a: 'c', b: 'r' }, cb: { a: 'c', b: 'b' }, cl: { a: 'c', b: 'l' } },
  pieces: [['P01', 'tr', 'ct', 'cr'], ['P02', 'rb', 'cr', 'cb'], ['P03', 'bl', 'cb', 'cl'], ['P04', 'lt', 'cl', 'ct']].map(([id, o, x, y]) => ({ id, role: 'facet', edges: x === 'ct' ? [o, y, x] : o === 'rb' ? [o, y, x] : o === 'bl' ? [o, y, x] : [o, x, y] })),
  loops: ['t'] };
