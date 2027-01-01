import { Blueprint, difficulty, Pt } from './geometry';

export type Grammar = 'lotus' | 'fish' | 'dragonfly';
export interface Plan { grammar: Grammar; layers: number; stretch: number }
export const isPlan = (p: any): p is Plan => ['lotus', 'fish', 'dragonfly'].includes(p?.grammar) && Number.isFinite(p.layers) && Number.isFinite(p.stretch);
const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Seams are created once and reused, so neighbouring pieces share exactly the same curve.
function builder(name: string, stretch: number) {
  const b: Blueprint = { name, difficulty: '', nodes: {}, edges: {}, pieces: [], decor: [], loops: [] };
  const pt = ([x, y]: Pt): Pt => [Math.round(400 + (x - 400) * stretch), y];
  const node = (id: string, p: Pt) => { b.nodes[id] = pt(p); return id; };
  const edge = (a: string, z: string, ...c: Pt[]) => { const id = `e${Object.keys(b.edges).length}`; b.edges[id] = { a, b: z, c: c.map(pt) }; return id; };
  const piece = (role: string, ...edges: string[]) => { b.pieces.push({ id: 'P' + String(b.pieces.length + 1).padStart(2, '0'), role, edges }); };
  const done = () => { b.difficulty = difficulty(b.pieces.length); return b; };
  return { b, pt, node, edge, piece, done };
}

function lotus(layers: number, stretch: number) {
  const g = builder('Lotus on water', stretch), { node, edge, piece } = g;
  node('T', [400, 190]);
  const base: Record<number, string[]> = {};
  for (const s of [1, -1]) {
    const p = (x: number, y: number): Pt => [400 + s * x, y];
    const n = (id: string, x: number, y: number) => node(id + s, p(x, y));
    n('B', 75, 720); n('J1', 95, 470); n('R1', 170, 712); n('T1', 235, 300); n('J2', 220, 505);
    n('R2', 265, 685); n('T2', 355, 420); n('J3', 310, 575); n('R3', 345, 640); n('T3', 400, 520);
    let seam = edge('J1' + s, 'B' + s, p(100, 560), p(95, 650));
    const top = edge('T', 'J1' + s, p(45, 260), p(95, 360));
    base[s] = ['B' + s];
    const shape: Pt[][] = [
      [p(120, 390), p(170, 320), p(255, 390), p(245, 450), p(205, 580), p(185, 650)],
      [p(250, 450), p(300, 420), p(360, 480), p(335, 545), p(290, 620), p(275, 655)],
      [p(340, 545), p(370, 520), p(395, 565), p(375, 615)]
    ];
    if (s === 1) g.b.decor = [];
    const chain = [seam, top];
    for (let k = 1; k <= layers; k++) {
      const c = shape[k - 1], last = k === layers;
      const up = edge('J' + k + s, 'T' + k + s, c[0], c[1]);
      const bottom = edge(base[s][k - 1], 'R' + k + s);
      base[s].push('R' + k + s);
      if (last) { piece('petal', seam, bottom, edge('R' + k + s, 'T' + k + s, ...(k === 3 ? [c[3], c[2]] : [c[5], c[4], ].slice(0, 2))), up); break; }
      const tip = edge('T' + k + s, 'J' + (k + 1) + s, c[2], c[3]), low = edge('J' + (k + 1) + s, 'R' + k + s, c[4], c[5]);
      piece('petal', seam, bottom, low, tip, up);
      seam = low;
    }
    if (chain.length && s === -1) piece('centre petal', top, chain[0], edge('B-1', 'B1', [370, 735], [430, 735]), baseSeam(g, 1), topSeam(g, 1));
  }
  // water: one piece under every petal base, sharing the base edges
  const row = [...base[-1]].reverse().concat(base[1]);
  const drop = row.map((id, i) => { const [x, y] = g.b.nodes[id]; const q = `Q${i}`; g.b.nodes[q] = [x, Math.round(y + 95 + 40 * Math.sin(Math.PI * i / (row.length - 1)))]; return { q, side: edge(id, q) }; });
  for (let i = 0; i + 1 < row.length; i++) {
    const shared = Object.keys(g.b.edges).find(k => { const e = g.b.edges[k]; return (e.a === row[i] && e.b === row[i + 1]) || (e.b === row[i] && e.a === row[i + 1]); })!;
    piece('water', shared, drop[i + 1].side, edge(drop[i + 1].q, drop[i].q), drop[i].side);
  }
  g.b.loops = ['T'];
  return g.done();
}
const find = (g: ReturnType<typeof builder>, a: string, z: string) => Object.keys(g.b.edges).find(k => g.b.edges[k].a === a && g.b.edges[k].b === z)!;
const baseSeam = (g: ReturnType<typeof builder>, s: number) => find(g, 'J1' + s, 'B' + s);
const topSeam = (g: ReturnType<typeof builder>, s: number) => find(g, 'T', 'J1' + s);

function fish(layers: number, stretch: number) {
  const g = builder('Reef fish', stretch), { node, edge, piece } = g;
  const cols: [number, number, number][] = layers === 2 ? [[270, 390, 710], [540, 450, 650]] : [[250, 405, 695], [405, 365, 735], [560, 455, 645]];
  node('N', [80, 550]);
  cols.forEach(([x, u, d], i) => { node('U' + i, [x, u]); node('M' + i, [x + 30, 550]); node('D' + i, [x, d]); });
  const up = cols.map((_, i) => edge('U' + i, 'M' + i, [cols[i][0] + 30, 500]));
  const dn = cols.map((_, i) => edge('M' + i, 'D' + i, [cols[i][0] + 30, 600]));
  const mid = edge('N', 'M0', [160, 570]);
  piece('head', edge('N', 'U0', [110, 450], [180, 400]), up[0], mid);
  piece('jaw', mid, dn[0], edge('D0', 'N', [170, 690], [105, 630]));
  for (let i = 0; i + 1 < cols.length; i++) {
    const [x, u, d] = cols[i], [x2, u2, d2] = cols[i + 1], c = (x + x2) / 2;
    const back = edge('U' + i, 'U' + (i + 1), [c, Math.min(u, u2) - 25]), belly = edge('D' + i, 'D' + (i + 1), [c, Math.max(d, d2) + 25]), line = edge('M' + i, 'M' + (i + 1), [c + 30, 535]);
    piece('back', back, up[i + 1], line, up[i]);
    piece('belly', line, dn[i + 1], belly, dn[i]);
    if (i === 0) {
      piece('top fin', back, edge('U1', 'U0', [x2 + 40, u2 - 150], [x + 40, u - 120]));
      piece('belly fin', belly, edge('D1', 'D0', [x2 + 40, d2 + 130], [x + 40, d + 100]));
    }
  }
  const z = cols.length - 1;
  node('TU', [745, 380]); node('TM', [660, 550]); node('TD', [745, 720]);
  const axis = edge('M' + z, 'TM');
  piece('tail', up[z], axis, edge('TM', 'TU', [690, 480]), edge('TU', 'U' + z, [660, 390]));
  piece('tail', axis, edge('TM', 'TD', [690, 620]), edge('TD', 'D' + z, [660, 710]), dn[z]);
  g.b.decor = [[g.pt([175, 500]), g.pt([200, 475]), g.pt([215, 520]), g.pt([175, 500])]];
  g.b.loops = ['U1'];
  return g.done();
}

function dragonfly(layers: number, stretch: number) {
  const g = builder('Dragonfly', stretch), { node, edge, piece } = g;
  const rows = [300, 415, 525], widths = [46, 40, 32, 24];
  const step = 390 / layers;
  for (const s of [1, -1]) {
    rows.forEach((y, i) => node(`A${i}${s}`, [400 + s * 38, y]));
    for (let k = 1; k <= layers; k++) node(`S${k}${s}`, [400 + s * widths[k - 1 + (4 - layers)] , 525 + step * k]);
  }
  const neck = edge('A0-1', 'A01'), waist = edge('A2-1', 'A21');
  piece('head', edge('A0-1', 'A01', [330, 190], [470, 190]), neck);
  const sides: Record<number, string[]> = {};
  for (const s of [1, -1]) sides[s] = [edge(`A0${s}`, `A1${s}`), edge(`A1${s}`, `A2${s}`)];
  piece('thorax', neck, ...sides[1], waist, sides[-1][1], sides[-1][0]);
  let last = waist, prev = ['A2-1', 'A21'];
  for (let k = 1; k <= layers; k++) {
    const l = `S${k}-1`, r = `S${k}1`, cross = edge(l, r, [400, 525 + step * k + 25]);
    piece('abdomen', last, edge(prev[1], r), cross, edge(l, prev[0]));
    last = cross; prev = [l, r];
  }
  for (const s of [1, -1]) {
    const p = (x: number, y: number): Pt => [400 + s * x, y];
    const wing = (id: string, a: string, z: string, attach: string, P: Pt, tip: Pt, Q: Pt, c: Pt[]) => {
      node('P' + id, P); node('W' + id, tip); node('Q' + id, Q);
      const seam = edge('P' + id, 'Q' + id);
      piece('wing', edge(a, 'P' + id, c[0], c[1]), seam, edge('Q' + id, z, c[6], c[7]), attach);
      piece('wing tip', edge('P' + id, 'W' + id, c[2], c[3]), edge('W' + id, 'Q' + id, c[4], c[5]), seam);
    };
    wing('u' + s, `A0${s}`, `A1${s}`, sides[s][0], p(190, 205), p(370, 260), p(185, 390),
      [p(75, 235), p(130, 205), p(270, 200), p(365, 205), p(375, 345), p(275, 395), p(130, 390), p(70, 420)]);
    wing('l' + s, `A1${s}`, `A2${s}`, sides[s][1], p(175, 450), p(315, 610), p(130, 585),
      [p(80, 420), p(130, 430), p(250, 480), p(330, 540), p(305, 665), p(200, 645), p(85, 560), p(55, 545)]);
  }
  g.b.loops = ['Pu1'];
  return g.done();
}

export function build(plan: Plan): Blueprint {
  const layers = Math.round(limit(plan.layers, 2, 3)), stretch = limit(plan.stretch, 0.85, 1);
  return { lotus, fish, dragonfly }[plan.grammar](layers, stretch);
}
