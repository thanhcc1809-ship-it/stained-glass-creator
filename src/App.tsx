import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { Download, Lightbulb, Save } from 'lucide-react';
import { audit, Blueprint, DEMO, difficulty, isBlueprint, layout, bounds, toSvg, weighted } from './geometry';
import './style.css';

const TOPICS = ['Surprise me', 'Botanical & flowers', 'Birds & wildlife', 'Insects & butterflies', 'Marine life', 'Fruits & nature', 'Celestial & geometric', 'Fantasy creatures', 'Seasonal & holidays', 'Home & decorative objects', 'Spiritual & symbolic', 'Minimalist figures', 'Original mixes'];
interface Project { id: string; title: string; idea?: any; report?: Record<string, string>; blueprint?: Blueprint; review?: { aesthetic: number; originality: number; recommendations: string[] }; height: number; line: number }
const fresh = (): Project => ({ id: crypto.randomUUID(), title: 'Untitled', height: 250, line: 1.2 });
const load = (): Project[] => { try { return JSON.parse(localStorage.getItem('glass') ?? '[]'); } catch { return []; } };

function App() {
  const [token, setToken] = useState(''), [ai, setAi] = useState('DISCONNECTED'), [diag, setDiag] = useState('');
  const connected = !['DISCONNECTED', 'VALIDATING'].includes(ai);
  const [topic, setTopic] = useState(TOPICS[0]), [theme, setTheme] = useState(''), [ideas, setIdeas] = useState<any[]>([]);
  const [p, setP] = useState(fresh), [saved, setSaved] = useState(load);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [change, setChange] = useState('');
  const patch = (v: Partial<Project>) => setP(o => ({ ...o, ...v }));

  async function call(action: string, data: unknown = {}) {
    let r: Response;
    try { r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, data }), signal: AbortSignal.timeout(58000) }); }
    catch (e) { throw Object.assign(Error((e as Error).name === 'TimeoutError' ? 'No answer from the server after 58 seconds.' : 'Could not reach the server. Check your connection.'), { code: (e as Error).name === 'TimeoutError' ? 'REQUEST_TIMEOUT' : 'AI_UNAVAILABLE' }); }
    const j = await r.json().catch(() => null);
    if (r.ok && j) { if (action !== 'connect') setAi('AI_READY'); return j.result ?? j; }
    const code: string = j?.errorCode ?? ([502, 504].includes(r.status) ? 'REQUEST_TIMEOUT' : 'AI_UNAVAILABLE');
    setDiag(`HTTP ${r.status}, ${code}, ${j?.stage ?? 'platform'}, ID ${j?.correlationId ?? 'none'}`);
    if (action !== 'connect') setAi(['QUOTA_EXHAUSTED', 'MODEL_UNAVAILABLE', 'PERMISSION_ERROR', 'REQUEST_TIMEOUT'].includes(code) ? code : 'AI_UNAVAILABLE');
    throw Object.assign(Error(j?.message ?? `The server failed with HTTP ${r.status}.`), { code });
  }
  const test = () => run('Testing AI', async () => { setAi('TESTING_INFERENCE'); await call('test'); setDiag(''); });
  const connect = () => run('Connecting', async () => {
    setAi('VALIDATING'); setDiag('');
    try { await call('connect'); } catch (e) { setAi('DISCONNECTED'); throw e; }
    setAi('TESTING_INFERENCE'); await call('test');
  });
  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); }
    setBusy('');
  }
  const brainstorm = (extra = '') => run('Brainstorming', async () => {
    const r = await call('brainstorm', { topic, theme, extra });
    if (!Array.isArray(r.ideas)) throw Error('The AI returned no ideas. Try again.');
    setIdeas(r.ideas);
  });
  const design = (idea: any) => run('Designing', async () => {
    const r = await call('design', { idea, revision: change, previous: p.report });
    if (!r.report) throw Error('The AI returned no report. Try again.');
    patch({ idea, title: String(idea.name), report: r.report });
  });
  // The last valid blueprint is replaced only by a structurally valid one.
  const blueprint = (request: string) => run('Drawing the blueprint', async () => {
    const input = { idea: p.idea, report: p.report, request, previous: p.blueprint };
    let b = await call('blueprint', input);
    const problems = isBlueprint(b) ? audit(b, p.height, p.line).issues.filter(i => i.level === 'FAIL').map(i => i.text) : ['Output did not match the schema.'];
    if (problems.length) {
      const again = await call('blueprint', { ...input, previous: b, request: 'Fix these errors: ' + problems.slice(0, 12).join(' ') });
      if (isBlueprint(again)) b = again;
    }
    if (!isBlueprint(b)) throw Error('Invalid blueprint. Your last valid pattern is unchanged.');
    patch({ blueprint: b, review: undefined });
  });
  const review = () => run('Reviewing', async () => {
    const r = await call('evaluate', { idea: p.idea, blueprint: p.blueprint });
    if (![r.aesthetic, r.originality].every(v => v >= 0 && v <= 100) || !Array.isArray(r.recommendations)) throw Error('Invalid review. Try again.');
    patch({ review: r });
  });
  function store(list: Project[]) {
    try { localStorage.setItem('glass', JSON.stringify(list)); setSaved(list); }
    catch { setError('Could not save. Browser storage is full or blocked.'); }
  }
  const b = p.blueprint, a = b && audit(b, p.height, p.line), svg = b && toSvg(b, p.height, p.line);
  const file = p.title.replace(/[^\w-]+/g, '-');

  async function pdf(preview: boolean) {
    const box = bounds(b!), at = layout(box.w, box.h, p.height);
    const el = new DOMParser().parseFromString(svg!, 'image/svg+xml').documentElement;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    await svg2pdf(el, doc, at);
    if (Math.round(doc.internal.pageSize.getWidth()) !== 210 || at.x < 11.9 || at.y < 11.9) throw Error('PDF layout check failed.');
    if (preview) window.open(doc.output('bloburl'), '_blank'); else doc.save(file + '.pdf');
  }
  function downloadSvg() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([svg!], { type: 'image/svg+xml' }));
    link.download = file + '.svg'; link.click();
  }

  return <main>
    <header><h1>Stained Glass Pattern Creator</h1>
      {connected ? <p>{ai === 'AI_READY' ? 'AI ready' : ai === 'TESTING_INFERENCE' ? 'Token verified. Testing AI' : 'Token verified. AI problem: ' + ai.toLowerCase().replace(/_/g, ' ')} <button disabled={!!busy} onClick={test}>Test AI</button> <button onClick={() => { setToken(''); setAi('DISCONNECTED'); setDiag(''); }}>Disconnect</button></p>
        : <p><input type="password" autoComplete="off" aria-label="Cloudflare API Token" placeholder="Cloudflare API Token" value={token} onChange={e => setToken(e.target.value.trim())} />
          <button disabled={!!busy} onClick={connect}>Connect</button></p>}
    </header>
    {busy && <p role="status">{busy}…</p>}{error && <p role="alert">{error}</p>}{diag && <details><summary>Connection diagnostics</summary>{diag}</details>}
    <fieldset disabled={!!busy}>
      <section><h2>1. Idea</h2>
        <select value={topic} onChange={e => setTopic(e.target.value)}>{TOPICS.map(t => <option key={t}>{t}</option>)}</select>
        <input placeholder="Subject or theme (optional)" value={theme} onChange={e => setTheme(e.target.value)} />
        <button disabled={!connected} onClick={() => brainstorm()}><Lightbulb size={16} /> {ideas.length ? 'Regenerate ideas' : 'Brainstorm'}</button>
        <button onClick={() => patch({ blueprint: DEMO, title: 'DEMO', report: undefined, idea: undefined, review: undefined })}>Open demo</button>
        <div className="ideas">{ideas.map((i, n) => <article key={n}><h3>{String(i.name)}</h3>
          <dl>{Object.entries(i).slice(1).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
          <button onClick={() => design(i)}>Explore this concept</button>
          <button onClick={() => brainstorm('Simpler alternatives to ' + JSON.stringify(i))}>Simpler versions</button>
          {n > 0 && <button onClick={() => brainstorm('Combine these: ' + JSON.stringify([ideas[0], i]))}>Combine with first</button>}
        </article>)}</div>
      </section>
      {p.report && <section><h2>2. Design direction</h2>
        <dl>{Object.entries(p.report).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
        <input placeholder="What should change?" value={change} onChange={e => setChange(e.target.value)} />
        <button disabled={!connected} onClick={() => design(p.idea)}>Revise direction</button>
        <button disabled={!connected} onClick={() => blueprint(change)}>Accept and create blueprint</button>
      </section>}
      {b && a && <section><h2>3. Pattern and audit: {a.status}</h2>
        <div className="work"><div className="paper" dangerouslySetInnerHTML={{ __html: svg! }} />
          <div>
            <p>{b.pieces.length} pieces, {difficulty(b.pieces.length)}. Small: {a.small}, narrow: {a.narrow}, sharp: {a.sharp}, open: {a.open}, crossings: {a.cross}.</p>
            <ul>{a.issues.map((i, n) => <li key={n}><b>{i.level}</b> {i.text}</li>)}</ul>
            <ul>{Object.entries(a.scores).map(([k, v]) => <li key={k}>{k}: {v}</li>)}
              {p.review && <><li>aesthetic (AI): {p.review.aesthetic}</li><li>originality (AI): {p.review.originality}</li><li><b>Overall: {weighted(a.scores, p.review.aesthetic, p.review.originality)}</b></li></>}</ul>
            {p.review?.recommendations.map((t, n) => <p key={n}>{String(t)}</p>)}
            <button disabled={!connected} onClick={review}>Score with AI</button>
            <p>Automated checks do not replace a test cut.</p>
            <label>Height {p.height} mm<input type="range" min="120" max="273" value={p.height} onChange={e => patch({ height: +e.target.value })} /></label>
            <label>Line {p.line} mm<input type="range" min="0.5" max="2.5" step="0.1" value={p.line} onChange={e => patch({ line: +e.target.value })} /></label>
            {p.idea && <><input placeholder="Refinement, e.g. fewer pieces" value={change} onChange={e => setChange(e.target.value)} />
              <button disabled={!connected} onClick={() => blueprint(change || 'Simplify and fix all warnings')}>Refine</button>
              <button disabled={!connected} onClick={() => blueprint('New composition, same concept')}>Regenerate</button></>}
          </div></div>
        <h2>4. Export</h2>
        {a.status === 'FAIL' && <p>Fix the failed checks before exporting.</p>}
        <button disabled={a.status === 'FAIL'} onClick={() => run('Building PDF', () => pdf(false))}><Download size={16} /> Download PDF (A4)</button>
        <button disabled={a.status === 'FAIL'} onClick={() => run('Building preview', () => pdf(true))}>Print preview</button>
        <button disabled={a.status === 'FAIL'} onClick={downloadSvg}>Download SVG</button>
      </section>}
      <section><h2>Pattern library</h2>
        <input aria-label="Project name" value={p.title} onChange={e => patch({ title: e.target.value })} />
        <button onClick={() => store([p, ...saved.filter(s => s.id !== p.id)])}><Save size={16} /> Save</button>
        <button onClick={() => setP(fresh())}>New project</button>
        <ul>{saved.map(s => <li key={s.id}>{s.title} <button onClick={() => setP(s)}>Open</button>
          <button onClick={() => store([{ ...s, id: crypto.randomUUID(), title: s.title + ' copy' }, ...saved])}>Duplicate</button>
          <button onClick={() => store(saved.filter(x => x.id !== s.id))}>Delete</button></li>)}</ul>
      </section>
    </fieldset>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
