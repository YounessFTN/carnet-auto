// Apre la vera estensione in un Chrome temporaneo (profilo usa e getta). Nessuna dipendenza: solo Node e Chrome.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const BIN = process.env.CHROME || { darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }[process.platform] || 'google-chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch(ext) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'carnet-auto-test-'));
  const p = spawn(BIN, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--lang=it', '--user-data-dir=' + prof, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, buf = ''; const wait = {}, errors = [], hooks = [];
  p.on('error', e => { console.error(`Chrome non trovato (${BIN}). Indica il percorso con la variabile CHROME.`, e.message); process.exit(1); });
  p.stdio[4].on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (m.id) { const w = wait[m.id]; delete wait[m.id]; m.error ? w[1](new Error(JSON.stringify(m.error))) : w[0](m.result); continue; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      hooks.forEach(h => h(m));
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((a, b) => { wait[++id] = [a, b]; p.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
  const extId = (await send('Extensions.loadUnpacked', { path: ext })).id;

  // `html(url)` serve pagine finte: nessuna richiesta arriva al sito vero.
  async function tab(url, html) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const d of ['Page', 'Runtime', 'Performance']) await send(d + '.enable', {}, s);
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
    await send('Emulation.setDeviceMetricsOverride', { width: 380, height: 1000, deviceScaleFactor: 1, mobile: false }, s);
    if (html) hooks.push(m => {
      if (m.method !== 'Fetch.requestPaused' || m.sessionId !== s) return;
      const body = html(new URL(m.params.request.url));
      send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: body ? 200 : 404, responseHeaders: [{ name: 'content-type', value: 'text/html; charset=utf-8' }], body: Buffer.from(body || '').toString('base64') }, s).catch(() => {});
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] }, s);
    // Nel pannello le foto diventano un'immagine minuscola.
    if (!html) hooks.push(m => m.method === 'Fetch.requestPaused' && m.sessionId === s && send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'image/svg+xml' }], body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>').toString('base64') }, s).catch(() => {}));
    const go = u => send('Page.navigate', { url: u }, s);
    const ev = async e => {
      const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }, s);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const metrics = async () => Object.fromEntries((await send('Performance.getMetrics', {}, s)).metrics.map(m => [m.name, m.value]));
    const gc = () => send('HeapProfiler.collectGarbage', {}, s);
    if (url) await go(url);
    return { s, go, ev, metrics, gc, close: () => send('Target.closeTarget', { targetId }) };
  }
  async function close() {
    await send('Browser.close').catch(() => {});
    await new Promise(r => { p.exitCode != null ? r() : p.once('exit', r); setTimeout(() => { p.kill('SIGKILL'); r(); }, 4000).unref(); });
    fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { tab, close, errors, panel: `chrome-extension://${extId}/panel.html`, kill: () => p.kill('SIGKILL') };
}
module.exports = { launch, sleep };
