const CF = 'https://api.cloudflare.com/client/v4';
// In order of preference. Check Cloudflare's catalog when one is retired.
const MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/zai-org/glm-4.7-flash', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
const TOKENS: Record<string, number> = { test: 32, brainstorm: 3000, design: 2000, blueprint: 7000, evaluate: 1200 };
const BUDGET_MS = 50000; // stays under the 60 s streaming limit so we can still answer
const FIRST_TRY_MS = 30000; // a slow model must leave time for the next one
const hits = new Map<string, number[]>();
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const GEO = `Coordinates lie in viewBox 0 0 800 1100. Return {"name":string,"difficulty":string,"nodes":{"n1":[x,y]},"edges":{"e1":{"a":"n1","b":"n2","c":[]}},"pieces":[{"id":"P01","role":string,"edges":["e1","e2","e3"]}],"decor":[[[x,y],[x,y]]],"loops":["n1"],"notes":[string]}.
"c" holds 0 (line), 1 (quadratic) or 2 (cubic) control points ordered from a to b. Each piece lists its edges in order around a closed boundary. Neighbouring pieces MUST reuse the same edge id. Edges never cross; split edges at every junction by adding a node. Pieces tile the silhouette with no gaps or overlaps. "decor" items are 2-4 points and are not cut lines. "loops" are 1-2 node ids at the top of the outline. Beginners: 8-20 large pieces, gentle curves, no points under 30 degrees, no necks.`;
const ROLES: Record<string, string> = {
  test: 'Return {"ok":true}.',
  brainstorm: 'You are a creative stained glass concept designer. Propose 6 original, varied, buildable concepts. No copyrighted characters or existing commercial patterns. Keep every value under 20 words. Return {"ideas":[{"name","subject","story","identity","silhouette","palette","construction","difficulty","pieces","appeal","originality"}]} with string values.',
  design: 'You are a professional stained glass pattern designer who thinks about cutting, grinding, foiling and soldering. Return {"report":{"concept","visualDirection","silhouette","pieceArchitecture","complexity","beginnerAccess","manufacturingConcerns","originality","improvements","finalDirection"}} with string values. Originality is an assessment, not legal advice.',
  blueprint: 'You are a stained glass production engineer. Draw only the subject of the approved idea and never add other subjects. A single outline is not a pattern: return at least 8 closed pieces. ' + GEO,
  evaluate: 'You are a strict stained glass quality reviewer. You see geometry, not a picture. Return {"aesthetic":0-100,"originality":0-100,"recommendations":[string]}, naming piece ids.'
};

type Fail = [status: number, errorCode: string, message: string, retry?: boolean];
function classify(status: number, j: any): Fail {
  const code = j?.errors?.[0]?.code;
  if (code === 3036) return [429, 'QUOTA_EXHAUSTED', 'The daily free Workers AI allowance is used up.'];
  if (code === 5035) return [403, 'MODEL_UNAVAILABLE', 'The model needs a paid Workers plan.', true];
  if (code === 5007 || code === 5028 || status === 404) return [404, 'MODEL_UNAVAILABLE', 'The model is not available.', true];
  if (code === 3007 || status === 408) return [408, 'REQUEST_TIMEOUT', 'Cloudflare timed out while running the model.', true];
  if (status === 401) return [401, 'INVALID_TOKEN', 'The token is invalid or expired.'];
  if (status === 403) return [403, 'PERMISSION_ERROR', 'The token is missing a Workers AI permission.'];
  if (status === 429) return [429, 'RATE_LIMITED', 'Cloudflare is at capacity or rate limiting. Wait and retry.', true];
  if (status === 400) return [400, 'BAD_MODEL_INPUT', 'The model rejected the request.', true];
  return [502, 'AI_UNAVAILABLE', 'Cloudflare returned a server error.', true];
}

async function handle(req: Request) {
  const correlationId = crypto.randomUUID(), start = Date.now();
  const log = (stage: string, extra: object = {}) => console.log(JSON.stringify({ correlationId, stage, ms: Date.now() - start, ...extra }));
  const fail = (stage: string, [status, errorCode, message]: Fail) => {
    log(stage, { status, errorCode });
    return reply(status, { success: false, status, stage, errorCode, message, correlationId });
  };
  if (req.method !== 'POST') return fail('REQUEST', [405, 'BAD_REQUEST', 'Use POST.']);
  const ip = req.headers.get('x-nf-client-connection-ip') ?? '?';
  const recent = (hits.get(ip) ?? []).filter(t => Date.now() - t < 60000);
  if (recent.length >= 12) return fail('REQUEST', [429, 'RATE_LIMITED', 'Too many requests. Wait a minute.']);
  hits.set(ip, [...recent, Date.now()]);
  let body: any;
  try { body = await req.json(); } catch { return fail('REQUEST', [400, 'BAD_REQUEST', 'Invalid request.']); }
  const { token, action, data } = body ?? {};
  if (typeof token !== 'string' || !/^[\w-]{20,200}$/.test(token)) return fail('REQUEST', [401, 'INVALID_TOKEN', 'Paste a valid Cloudflare API token.']);
  if (action !== 'connect' && !Object.hasOwn(ROLES, action)) return fail('REQUEST', [400, 'BAD_REQUEST', 'Unknown action.']);
  const input = JSON.stringify(data ?? {});
  if (input.length > 30000) return fail('REQUEST', [413, 'BAD_REQUEST', 'Request too large.']);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const left = () => Math.max(1, BUDGET_MS - (Date.now() - start));
  let stage = 'ACCOUNT_DISCOVERY';
  try {
    const res = await fetch(`${CF}/accounts`, { headers, signal: AbortSignal.timeout(10000) });
    const accounts: any = await res.json();
    if (!res.ok || !accounts.result?.length) return fail(stage, res.status === 401 || res.status === 400
      ? [401, 'INVALID_TOKEN', 'The token is invalid or expired.']
      : [403, 'PERMISSION_ERROR', 'No account found. Give the token Account Settings: Read.']);
    let account = '';
    for (const a of [...accounts.result].sort((x: any, y: any) => x.id.localeCompare(y.id))) {
      const r = await fetch(`${CF}/accounts/${a.id}/ai/models/search?per_page=1`, { headers, signal: AbortSignal.timeout(8000) });
      if (r.ok) { account = a.id; break; }
    }
    if (!account) return fail(stage, [403, 'PERMISSION_ERROR', 'Token cannot use Workers AI. Add Workers AI: Read and Edit.']);
    log(stage);
    if (action === 'connect') return reply(200, { ok: true });

    stage = 'AI_INFERENCE';
    let last: Fail = [502, 'AI_UNAVAILABLE', 'No model answered.'];
    for (const [i, model] of MODELS.entries()) {
      if (left() < 12000) break;
      log(stage, { model, event: 'start' });
      const limit = i === 0 ? Math.min(FIRST_TRY_MS, left()) : left();
      let r: Response, j: any;
      try {
      r = await fetch(`${CF}/accounts/${account}/ai/run/${model}`, { method: 'POST', headers, signal: AbortSignal.timeout(limit),
        body: JSON.stringify({ max_tokens: TOKENS[action], ...(model.includes('llama') ? {} : { chat_template_kwargs: { enable_thinking: false } }),
          messages: [{ role: 'system', content: ROLES[action] + ' Reply with one JSON object only.' }, { role: 'user', content: input }] }) });
      j = await r.json().catch(e => { if (e.name === 'TimeoutError') throw e; return null; });
      } catch (e) {
        if ((e as Error).name !== 'TimeoutError') throw e;
        last = [504, 'REQUEST_TIMEOUT', 'The AI models were too slow. Try again.'];
        log(stage, { model, event: 'timeout' });
        continue;
      }
      log(stage, { model, status: r.status, cfCode: j?.errors?.[0]?.code });
      if (!r.ok) { last = classify(r.status, j); if (last[3]) continue; break; }
      const out = j?.result?.response ?? j?.result?.choices?.[0]?.message?.content;
      if (out && typeof out === 'object') return reply(200, { result: out, model });
      const text = String(out ?? '');
      try { return reply(200, { result: JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), model }); }
      catch { last = [502, 'BAD_AI_RESPONSE', 'The model did not return complete JSON. Try again.']; log('JSON_VALIDATION', { model, ok: false }); }
    }
    return fail(stage, last);
  } catch (e) {
    return fail(stage, (e as Error).name === 'TimeoutError'
      ? [504, 'REQUEST_TIMEOUT', 'The AI request took too long.']
      : [502, 'AI_UNAVAILABLE', 'Could not reach Cloudflare.']);
  }
}

// Answer at once and send spaces while the model works. Spaces before JSON are still
// valid JSON, and a streamed response is not cut off by a short gateway wait.
export default async (req: Request) => {
  const copy = new Request(req.url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? await req.text() : undefined });
  const enc = new TextEncoder();
  let beat: ReturnType<typeof setInterval>, open = true;
  const body = new ReadableStream({
    async start(c) {
      const send = (s: string) => { if (open) c.enqueue(enc.encode(s)); };
      send(' ');
      beat = setInterval(() => send(' '), 2000);
      try { send(await (await handle(copy)).text()); }
      catch { send(JSON.stringify({ success: false, status: 500, stage: 'FUNCTION', errorCode: 'AI_UNAVAILABLE', message: 'The server function crashed.' })); }
      clearInterval(beat);
      if (open) c.close();
    },
    cancel() { open = false; clearInterval(beat); }
  });
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
};
export const config = { path: '/api' };
