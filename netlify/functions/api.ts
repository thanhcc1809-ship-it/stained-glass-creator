const CF = 'https://api.cloudflare.com/client/v4';
// Small models only, in order of preference. Check Cloudflare's catalog when one is retired.
const MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/qwen/qwen3.8-27b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct-fast'];
const hits = new Map<string, number[]>();
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const GEO = `Coordinates lie in viewBox 0 0 800 1100. Return {"name":string,"difficulty":string,"nodes":{"n1":[x,y]},"edges":{"e1":{"a":"n1","b":"n2","c":[]}},"pieces":[{"id":"P01","role":string,"edges":["e1","e2","e3"]}],"decor":[[[x,y],[x,y]]],"loops":["n1"],"notes":[string]}.
"c" holds 0 (line), 1 (quadratic) or 2 (cubic) control points ordered from a to b. Each piece lists its edges in order around a closed boundary. Neighbouring pieces MUST reuse the same edge id. Edges never cross; split edges at every junction by adding a node. Pieces tile the silhouette with no gaps or overlaps. "decor" items are 2-4 points and are not cut lines. "loops" are 1-2 node ids at the top of the outline. Beginners: 8-20 large pieces, gentle curves, no points under 30 degrees, no necks.`;
const ROLES: Record<string, string> = {
  brainstorm: 'You are a creative stained glass concept designer. Propose 6 original, varied, buildable concepts. No copyrighted characters or existing commercial patterns. Return {"ideas":[{"name","subject","story","identity","silhouette","palette","construction","difficulty","pieces","appeal","originality"}]} with string values.',
  design: 'You are a professional stained glass pattern designer who thinks about cutting, grinding, foiling and soldering. Return {"report":{"concept","visualDirection","silhouette","pieceArchitecture","complexity","beginnerAccess","manufacturingConcerns","originality","improvements","finalDirection"}} with string values. Originality is an assessment, not legal advice.',
  blueprint: 'You are a stained glass production engineer. ' + GEO,
  evaluate: 'You are a strict stained glass quality reviewer. You see geometry, not a picture. Return {"aesthetic":0-100,"originality":0-100,"recommendations":[string]}, naming piece ids.'
};

export default async (req: Request) => {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const ip = req.headers.get('x-nf-client-connection-ip') ?? '?';
  const recent = (hits.get(ip) ?? []).filter(t => Date.now() - t < 60000);
  if (recent.length >= 12) return reply(429, { error: 'Too many requests. Wait a minute.' });
  hits.set(ip, [...recent, Date.now()]);
  let body: any;
  try { body = await req.json(); } catch { return reply(400, { error: 'Invalid request.' }); }
  const { token, action, data } = body ?? {};
  if (typeof token !== 'string' || !/^[\w-]{20,200}$/.test(token)) return reply(401, { error: 'Paste a valid Cloudflare API token.' });
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  try {
    const accounts: any = await (await fetch(`${CF}/accounts`, { headers })).json();
    if (!accounts.success || !accounts.result?.length) return reply(403, { error: 'No account found. Check the token and give it Account Settings: Read.' });
    let account = '';
    for (const a of [...accounts.result].sort((x: any, y: any) => x.id.localeCompare(y.id))) {
      const r = await fetch(`${CF}/accounts/${a.id}/ai/models/search?per_page=1`, { headers });
      if (r.ok) { account = a.id; break; }
    }
    if (!account) return reply(403, { error: 'Token cannot use Workers AI. Add Workers AI: Read and Edit.' });
    if (action === 'connect') return reply(200, { ok: true });
    if (!Object.hasOwn(ROLES, action)) return reply(400, { error: 'Unknown action.' });
    const input = JSON.stringify(data ?? {});
    if (input.length > 30000) return reply(413, { error: 'Request too large.' });
    for (const model of MODELS) {
      const r = await fetch(`${CF}/accounts/${account}/ai/run/${model}`, { method: 'POST', headers, body: JSON.stringify({ max_tokens: 7000, messages: [
        { role: 'system', content: ROLES[action] + ' Reply with one JSON object only.' }, { role: 'user', content: input }] }) });
      if (r.status === 429) return reply(429, { error: 'Cloudflare rate limit or daily free allocation reached.' });
      if (!r.ok) continue;
      const j: any = await r.json();
      const out = j.result?.response ?? j.result?.choices?.[0]?.message?.content;
      if (out && typeof out === 'object') return reply(200, { result: out, model });
      const text = String(out ?? '');
      try { return reply(200, { result: JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), model }); } catch { continue; }
    }
    return reply(502, { error: 'No listed model was available or returned valid JSON. Try again.' });
  } catch { return reply(502, { error: 'Could not reach Cloudflare. Try again.' }); }
};
export const config = { path: '/api' };
