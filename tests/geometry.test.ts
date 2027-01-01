import { test, expect } from 'vitest';
import { audit, DEMO, difficulty, isBlueprint, layout, toSvg, weighted } from '../src/geometry';
test('demo validates', () => { expect(isBlueprint(DEMO)).toBe(true); expect(audit(DEMO, 250, 1.2).issues).toEqual([]); });
test('open piece fails', () => { const b = structuredClone(DEMO); b.pieces[0].edges.pop(); expect(audit(b, 250, 1.2).status).toBe('FAIL'); });
test('svg', () => expect(toSvg(DEMO, 250, 1.2)).toContain('<path'));
test('difficulty and score', () => { expect(difficulty(20)).toBe('Beginner+'); const s = { feasibility: 100, distribution: 100, lines: 100, structure: 100, print: 100 }; expect(weighted(s, 100, 100)).toBe(100); });
test('fits A4', () => { const a = layout(600, 900, 400); expect(a.width).toBeLessThanOrEqual(186); expect(a.height).toBeLessThanOrEqual(273); });
