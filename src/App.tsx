import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { Download, Lightbulb, Save } from 'lucide-react';
import { audit, Blueprint, DEMO, flower, difficulty, isBlueprint, layout, bounds, toSvg, weighted } from './geometry';
import './style.css';

const TOPICS = ['Surprise me', 'Botanical & flowers', 'Birds & wildlife', 'Insects & butterflies', 'Marine life', 'Fruits & nature', 'Celestial & geometric', 'Fantasy creatures', 'Seasonal & holidays', 'Home & decorative objects', 'Spiritual & symbolic', 'Minimalist figures', 'Original mixes'];
interface Project { id: string; title: string; idea?: any; report?: Record<string, string>; blueprint?: Blueprint; review?: { aesthetic: number; originality: number; recommendations: string[] }; height: number; line: number; modified?: number }
const fresh = (): Project => ({ id: crypto.randomUUID(), title: 'Untitled', height: 250, line: 1.2 });
const load = (): Project[] => { try { return JSON.parse(localStorage.getItem('glass') ?? '[]'); } catch { return []; } };

function App() {
  const [token, setToken] = useState(''), [ai, setAi] = useState('DISCONNECTED'), [diag, setDiag] = useState('');
  const connected = !['DISCONNECTED', 'VALIDATING'].includes(ai);
  const [topic, setTopic] = useState(TOPICS[0]), [theme, setTheme] = useState(''), [ideas, setIdeas] = useState<any[]>([]);
  const [p, setP] = useState(fresh), [saved, setSaved] = useState(load);
  const [view, setView] = useState('dashboard'), [zoom, setZoom] = useState(1), [mini, setMini] = useState(false);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [change, setChange] = useState('');
  const patch = (v: Partial<Project>) => setP(o => ({ ...o, ...v }));

  async function call(action: string, data: unknown = {}) {
    let r: Response;
    try { r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, data }), signal: AbortSignal.timeout(58000) }); }
    catch (e) { throw Object.assign(Error((e as Error).name === 'TimeoutError' ? 'No answer from the server after 58 seconds.' : 'Could not reach the server. Check your connection.'), { code: (e as Error).name === 'TimeoutError' ? 'REQUEST_TIMEOUT' : 'AI_UNAVAILABLE' }); }
    const j = await r.json().catch(() => null);
    if (r.ok && j && j.success !== false) { if (action !== 'connect') setAi('AI_READY'); return j.result ?? j; }
    const code: string = j?.errorCode ?? ([502, 504].includes(r.status) ? 'REQUEST_TIMEOUT' : 'AI_UNAVAILABLE');
    setDiag(`HTTP ${j?.status ?? r.status}, ${code}, ${j?.stage ?? 'platform'}, ID ${j?.correlationId ?? 'none'}`);
    if (action !== 'connect') setAi(['QUOTA_EXHAUSTED', 'MODEL_UNAVAILABLE', 'PERMISSION_ERROR', 'REQUEST_TIMEOUT'].includes(code) ? code : 'AI_UNAVAILABLE');
    throw Object.assign(Error(j?.message ?? (r.ok ? 'The server stopped before finishing. Check the Netlify function log.' : `The server failed with HTTP ${r.status}.`)), { code });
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
    const same = idea === p.idea; // never carry another concept's work into this one
    const r = await call('design', { idea, revision: same ? change : '', previous: same ? p.report : undefined });
    if (!r.report) throw Error('The AI returned no report. Try again.');
    patch({ idea, title: String(idea.name), report: r.report, ...(same ? {} : { blueprint: undefined, review: undefined }) }); if (!same) setChange(''); setView('studio');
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
    const left = audit(b, p.height, p.line).issues.filter(i => i.level === 'FAIL');
    if (left.length) throw Error(`The AI drawing was rejected: ${left.slice(0, 3).map(i => i.text).join(' ')} Your previous pattern is unchanged.`);
    patch({ blueprint: b, review: undefined });
  });
  const review = () => run('Reviewing', async () => {
    const r = await call('evaluate', { idea: p.idea, blueprint: p.blueprint });
    if (![r.aesthetic, r.originality].every(v => v >= 0 && v <= 100) || !Array.isArray(r.recommendations)) throw Error('Invalid review. Try again.');
    patch({ review: r });
  });
  function store(list: Project[]) {
    try { localStorage.setItem('glass', JSON.stringify(list)); setSaved(list); return true; }
    catch { setError('Could not save. Browser storage is full or blocked.'); return false; }
  }
  const [note, setNote] = useState('');
  const save = () => { const item = { ...p, modified: Date.now() }; if (store([item, ...saved.filter(x => x.id !== p.id)])) { setP(item); setNote('Saved'); setTimeout(() => setNote(''), 2000); } };
  const open = (x: Project) => { setP(x); setZoom(1); setView('studio'); };
  const create = () => { setP(fresh()); setIdeas([]); setChange(''); setView('ideas'); };
  const demo = () => { setP({ ...fresh(), title: 'DEMO', blueprint: DEMO }); setZoom(1); setView('studio'); };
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

  const label = ai === 'AI_READY' ? 'AI ready' : ai.toLowerCase().replace(/_/g, ' ');
  const done = [!!p.idea, !!p.report, !!b, !!a && a.status !== 'FAIL', !!b, !!p.review, false];
  const go = (n: number) => { setView(n === 0 ? 'ideas' : 'studio'); setTimeout(() => document.getElementById('s' + n)?.scrollIntoView({ behavior: 'smooth' })); };
  const cards = <div className="grid">{saved.map(x => <article key={x.id}>
    <div className="thumb" dangerouslySetInnerHTML={{ __html: x.blueprint ? toSvg(x.blueprint, x.height, x.line) : '' }} />
    <h3>{x.title}</h3>
    <small>{x.blueprint ? `${difficulty(x.blueprint.pieces.length)} · ${x.blueprint.pieces.length} pieces` : 'Draft'}{x.modified ? ' · ' + new Date(x.modified).toLocaleDateString() : ''}</small>
    <div className="row"><button onClick={() => open(x)}>Open</button>
      <button className="ghost" onClick={() => { const t = prompt('New name', x.title)?.trim(); if (t) { store(saved.map(y => y.id === x.id ? { ...y, title: t } : y)); if (p.id === x.id) patch({ title: t }); } }}>Rename</button>
      <button className="ghost" onClick={() => store([{ ...x, id: crypto.randomUUID(), title: x.title + ' copy', modified: Date.now() }, ...saved])}>Duplicate</button>
      <button className="ghost" onClick={() => confirm(`Delete "${x.title}"?`) && store(saved.filter(y => y.id !== x.id))}>Delete</button></div>
  </article>)}</div>;
  const empty = <div className="card empty"><p>No saved patterns yet.</p><button onClick={create}>+ Create New Pattern</button> <button className="ghost" onClick={demo}>Explore the demo</button></div>;

  return <div className={mini ? 'app mini' : 'app'}>
    <nav><strong>SOLARA<small>Stained glass pattern studio</small></strong>
      {([['dashboard', '⌂', 'Dashboard'], ['ideas', '✦', 'Idea Discovery'], ['studio', '◇', 'Design Studio'], ['library', '▤', 'Pattern Library'], ['settings', '⚙', 'Settings']]).map(([id, icon, name]) =>
        <button key={id} title={name} className={view === id ? 'on' : ''} onClick={() => setView(id)}><i>{icon}</i><span>{name}</span></button>)}
      <button onClick={() => setMini(!mini)} aria-label="Collapse sidebar"><i>{mini ? '»' : '«'}</i></button>
    </nav>
    <main>
      <header><input aria-label="Project name" value={p.title} onChange={e => patch({ title: e.target.value })} />
        <button className="ghost" onClick={save}><Save size={15} /> {note || 'Save'}</button>
        <button className={'pill ' + (ai === 'AI_READY' ? 'ok' : '')} onClick={() => setView('settings')}>● {label}</button></header>
      {(view === 'ideas' || view === 'studio') && <ol className="steps">{['Idea', 'Design', 'Blueprint', 'Audit', 'Pattern', 'Review', 'Export'].map((t, n) =>
        <li key={t} className={done[n] ? 'done' : ''}><button onClick={() => go(n)}>{done[n] ? '✓' : n + 1} {t}</button></li>)}</ol>}
      {busy && <p role="status" className="banner">{busy}…</p>}
      {error && <p role="alert" className="banner">{error}</p>}
      <fieldset disabled={!!busy}>
      {view === 'dashboard' && <>
        <div className="row spread"><h1>Your studio</h1><button onClick={create}>+ Create New Pattern</button></div>
        <h2>Recent projects</h2>{saved.length ? cards : empty}
      </>}
      {view === 'library' && <><h1>Pattern Library</h1>{saved.length ? cards : empty}</>}
      {view === 'settings' && <div className="card"><h1>Cloudflare AI</h1><p>Status: {label}. The token stays in memory only and is cleared on refresh.</p>
        {connected ? <div className="row"><button onClick={test}>Test AI</button><button className="ghost" onClick={() => { setToken(''); setAi('DISCONNECTED'); setDiag(''); }}>Disconnect</button></div>
          : <div className="row"><label>Cloudflare API Token<input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value.trim())} /></label><button disabled={!token} onClick={connect}>Connect</button></div>}
        {diag && <details><summary>Connection diagnostics</summary>{diag}</details>}</div>}
      {view === 'ideas' && <>
        <h1 id="s0">Find an idea</h1><p className="hint">Choose a category, add a theme if you like, then pick one concept to develop.</p>
        <div className="card row">
          <label>Category<select value={topic} onChange={e => setTopic(e.target.value)}>{TOPICS.map(t => <option key={t}>{t}</option>)}</select></label>
          <label>Theme (optional)<input value={theme} onChange={e => setTheme(e.target.value)} placeholder="e.g. lotus at dawn" /></label>
          <button disabled={!connected} onClick={() => brainstorm()}><Lightbulb size={15} /> {ideas.length ? 'Regenerate ideas' : 'Generate ideas'}</button>
          <button className="ghost" onClick={demo}>Open demo</button>
          {!connected && <button className="ghost" onClick={() => setView('settings')}>Connect AI first</button>}
        </div>
        <div className="grid">{ideas.map((i, n) => <article key={n}><h3>{String(i.name)}</h3><small>{String(i.difficulty)} · {String(i.pieces)} pieces</small><p>{String(i.story)}</p>
          <details><summary>Details</summary><dl>{Object.entries(i).filter(([k]) => !['name', 'story', 'difficulty', 'pieces'].includes(k)).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl></details>
          <div className="row"><button onClick={() => design(i)}>Explore</button>
            <button className="ghost" onClick={() => brainstorm('Variations of ' + JSON.stringify(i))}>Variations</button>
            <button className="ghost" onClick={() => brainstorm('Simpler alternatives to ' + JSON.stringify(i))}>Simplify</button>
            {n > 0 && <button className="ghost" onClick={() => brainstorm('Combine these: ' + JSON.stringify([ideas[0], i]))}>Combine with first</button>}</div>
        </article>)}</div>
      </>}
      {view === 'studio' && <div className="studio">
        <aside className="card"><h2 id="s1">Design direction</h2>
          {p.report ? <>
            <dl>{Object.entries(p.report).map(([k, v]) => <div key={k}><dt>{k.replace(/([A-Z])/g, ' $1')}</dt><dd>{String(v)}</dd></div>)}</dl>
            <label>What should change?<input value={change} onChange={e => setChange(e.target.value)} /></label>
            <button className="ghost" disabled={!connected} onClick={() => design(p.idea)}>Revise direction</button>
            <h2 id="s2">Blueprint</h2>
            <button disabled={!connected} onClick={() => blueprint(change)}>{b ? 'Refine blueprint' : 'Approve and create blueprint'}</button>
            <p className="hint">Or use a ready-made flower layout. It does not draw your concept.</p>
            <div className="row">{[6, 8, 10].map(n => <button key={n} className="ghost" onClick={() => patch({ blueprint: flower(n), review: undefined })}>{n}-petal flower ({2 * n + 1} pieces)</button>)}</div>
            {b && <div className="row">{['Simplify and reduce glass pieces', 'Refine curves', 'Improve beginner suitability', 'Improve symmetry', 'New composition, same concept'].map(t => <button key={t} className="ghost" disabled={!connected} onClick={() => blueprint(t)}>{t}</button>)}</div>}
          </> : <p className="hint">{b ? 'This project has no design report.' : <button onClick={() => setView('ideas')}>Pick an idea first</button>}</p>}
        </aside>
        <div className="canvas" id="s4">
          <div className="row"><button className="ghost" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(.5, z - .25))}>−</button><button className="ghost" onClick={() => setZoom(1)}>Fit {Math.round(zoom * 100)}%</button><button className="ghost" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(4, z + .25))}>+</button></div>
          <div className="paper">{svg ? <div style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }} dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="hint">Your pattern appears here.</p>}</div>
        </div>
        <aside className="card"><h2 id="s3">Audit{a && <span className={'pill ' + a.status}>{a.status}</span>}</h2>
          {b && a ? <>
            <p>{b.pieces.length} pieces · {difficulty(b.pieces.length)}<br />Small {a.small} · Narrow {a.narrow} · Sharp {a.sharp} · Open {a.open} · Crossings {a.cross}</p>
            <ul>{a.issues.map((i, n) => <li key={n} className={i.level}><b>{i.level}</b> {i.text}</li>)}</ul>
            <h2 id="s5">Review</h2>
            {Object.entries(a.scores).map(([k, v]) => <label key={k}>{k}: {v}<meter min="0" max="100" value={Number(v)} /></label>)}
            {p.review && <><p>Aesthetic (AI) {p.review.aesthetic} · Originality (AI) {p.review.originality}<br /><b>Overall {weighted(a.scores, p.review.aesthetic, p.review.originality)}</b></p>{p.review.recommendations.map((t, n) => <p key={n}>{String(t)}</p>)}</>}
            <button className="ghost" disabled={!connected} onClick={review}>Score with AI</button>
            <p className="hint">Automated checks do not replace a test cut.</p>
            <h2 id="s6">Export</h2>
            <label>Height {p.height} mm<input type="range" min="120" max="273" value={p.height} onChange={e => patch({ height: +e.target.value })} /></label>
            <label>Line {p.line} mm<input type="range" min="0.5" max="2.5" step="0.1" value={p.line} onChange={e => patch({ line: +e.target.value })} /></label>
            {a.status === 'FAIL' && <p role="alert">Fix the failed checks before exporting.</p>}
            <div className="row"><button disabled={a.status === 'FAIL'} onClick={() => run('Building PDF', () => pdf(false))}><Download size={15} /> PDF (A4)</button>
              <button className="ghost" disabled={a.status === 'FAIL'} onClick={() => run('Building preview', () => pdf(true))}>Preview</button>
              <button className="ghost" disabled={a.status === 'FAIL'} onClick={downloadSvg}>SVG</button></div>
          </> : <p className="hint">Create a blueprint to see checks and export.</p>}
        </aside>
      </div>}
      </fieldset>
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
