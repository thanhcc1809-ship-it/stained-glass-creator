import { test, expect } from 'vitest';
import { audit, DEMO, difficulty, flower, isBlueprint, layout, toSvg, weighted } from '../src/geometry';
test('demo validates', () => { expect(isBlueprint(DEMO)).toBe(true); expect(audit(DEMO, 250, 1.2).status).toBe('PASS'); });
test('flower templates have no failures', () => { for (const n of [6, 8, 10]) expect(audit(flower(n), 250, 1.2).issues.filter(i => i.level === 'FAIL')).toEqual([]); });
test('one piece fails with no perfect score', () => { const b = flower(8); b.pieces = b.pieces.slice(0, 1); const a = audit(b, 250, 1.2); expect(a.status).toBe('FAIL'); expect(Math.max(...Object.values(a.scores))).toBeLessThan(100); });
test('open piece fails', () => { const b = structuredClone(DEMO); b.pieces[0].edges.pop(); expect(audit(b, 250, 1.2).status).toBe('FAIL'); });
test('svg', () => expect(toSvg(DEMO, 250, 1.2)).toContain('<path'));
test('difficulty and score', () => { expect(difficulty(20)).toBe('Beginner+'); const s = { feasibility: 100, distribution: 100, lines: 100, structure: 100, print: 100 }; expect(weighted(s, 100, 100)).toBe(100); });
test('fits A4', () => { const a = layout(600, 900, 400); expect(a.width).toBeLessThanOrEqual(186); expect(a.height).toBeLessThanOrEqual(273); });
