import { test, expect, vi, afterEach } from 'vitest';
import api from '../netlify/functions/api';
afterEach(() => vi.unstubAllGlobals());
let n = 0;
function run(action: string, ai: () => Response) {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (u: string) => u.endsWith('/accounts') ? Response.json({ success: true, result: [{ id: 'a' }] })
    : u.includes('/ai/models/') ? Response.json({}) : ai());
  return api(new Request('http://x/api', { method: 'POST', headers: { 'x-nf-client-connection-ip': String(n++) }, body: JSON.stringify({ token: 'x'.repeat(40), action }) }));
}
const ok = () => Response.json({ result: { choices: [{ message: { content: '{"ok":true}' } }] } });
const err = (status: number, code: number) => () => Response.json({ errors: [{ code }] }, { status });
test('connect', async () => expect((await (await run('connect', ok)).json()).ok).toBe(true));
test('inference', async () => expect((await (await run('test', ok)).json()).result.ok).toBe(true));
test('quota', async () => expect((await (await run('test', err(429, 3036))).json()).errorCode).toBe('QUOTA_EXHAUSTED'));
test('permission', async () => expect((await (await run('test', err(403, 10000))).json()).errorCode).toBe('PERMISSION_ERROR'));
test('falls back', async () => { let i = 0; expect((await (await run('test', () => i++ ? ok() : err(400, 5007)())).json()).result.ok).toBe(true); });
test('slow first model falls back', async () => { let i = 0; const j = await (await run('test', () => { if (!i++) throw new DOMException('t', 'TimeoutError'); return ok(); })).json(); expect(j.result.ok).toBe(true); });
test('answers before the model does', async () => { const r = await run('test', () => ok()); const t = await r.text(); expect(r.status).toBe(200); expect(t.startsWith(' ')).toBe(true); });
test('timeout', async () => expect((await (await run('test', () => { throw new DOMException('t', 'TimeoutError'); })).json()).errorCode).toBe('REQUEST_TIMEOUT'));
