import { test, expect } from 'vitest';
import { audit, dcel } from '../src/geometry';
import { build, isPlan } from '../src/grammar';
test('every grammar builds a valid subdivision', () => {
  for (const grammar of ['lotus', 'fish', 'dragonfly'] as const) for (const layers of [2, 3]) for (const stretch of [0.9, 1, 1.15]) {
    const b = build({ grammar, layers, stretch });
    expect(audit(b, 250, 1.2).issues.filter(i => i.level === 'FAIL')).toEqual([]);
    const { halves, errors } = dcel(b);
    expect(errors).toEqual([]);
    for (const h of halves) { expect(h.next!.prev).toBe(h); if (h.twin) expect(h.twin.twin).toBe(h); }
  }
});
test('unsupported subjects are refused', () => expect(isPlan({ grammar: 'unsupported', layers: 2, stretch: 1 })).toBe(false));
