// WebView'e Chrome DevTools Protocol ile bağlanıp JS çalıştırır (yalnız test).
// node cdp.js eval '<fonksiyon gövdesi; return ...>'
// node cdp.js rect '<öğe döndüren ifade>'  -> {x,y,dpr} (CSS piksel, öğe ortası)
const port = process.env.CDP_PORT || 9222;
const [mode, src] = process.argv.slice(2);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const t = list.find(x => x.type === 'page' && /localhost/.test(x.url)) || list.find(x => x.type === 'page');
  if (!t) throw new Error('sayfa yok');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = {};
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m); };
  const send = (method, params) => new Promise(r => { const id = ++n; wait[id] = r; ws.send(JSON.stringify({ id, method, params })); });
  let body = src;
  if (mode === 'rect') body = `const el = (${src}); if (!el) return null; el.scrollIntoView({block:'center'}); await new Promise(r=>setTimeout(r,250)); const b = el.getBoundingClientRect(); return {x: b.left + b.width/2, y: b.top + b.height/2, dpr: devicePixelRatio, ih: innerHeight, iw: innerWidth};`;
  const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${body} })()`, awaitPromise: true, returnByValue: true, timeout: 20000 });
  if (r.result && r.result.exceptionDetails) { console.log('JSERR ' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text)); process.exit(2); }
  const v = r.result && r.result.result ? r.result.result.value : undefined;
  console.log(typeof v === 'string' ? v : JSON.stringify(v));
  ws.close(); process.exit(0);
})().catch(e => { console.log('CDPERR ' + e.message); process.exit(3); });
