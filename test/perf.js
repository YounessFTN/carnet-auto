// Test di prestazioni: node test/perf.js [--ext cartella] [--json file]
// Riempie il quaderno con annunci finti e misura ciò che l'utente sente. Esce con 1 se un limite è superato.
const path = require('path'), fs = require('fs'), { launch, sleep } = require('./chrome.js');
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
const EXT = path.resolve(arg('ext') || path.join(__dirname, '..'));

// Limiti in ms (MB per la memoria, nodi per il DOM), larghi rispetto ai valori misurati per reggere computer più lenti.
const LIMITS = {
  1000: { open: 700, step: 60, longest: 60, key: 40, question: 60, nodes: 4000, heap: 40 },
  5000: { open: 1500, step: 80, longest: 80, key: 60, question: 60, nodes: 4000, heap: 90 },
  page: { scan: 25 }
};

// Eseguita nel pannello: annunci del peso di quelli veri (circa 4 KB).
async function seed(n, totalPages) {
  const marche = ['Fiat', 'Volkswagen', 'Toyota', 'Lancia', 'Ford', 'Audi', 'BMW'], key = '/annunci-italia/vendita/auto/', out = {}, ids = [];
  const frase = 'Auto di esempio sempre tagliandata, unico proprietario, gomme nuove e revisione appena fatta. ';
  for (let i = 0; i < n; i++) {
    const id = String(700000000 + i), m = marche[i % 7], full = i % 2 === 0; ids.push(id);
    out['ad:' + id] = {
      id, url: `https://www.subito.it/auto/annuncio-di-esempio-${id}.htm`, titre: `${m} esempio ${i}`, marque: m, modele: 'Modello ' + i % 40, version: '1.2 Easy',
      prix_eur: 4000 + (i * 137) % 30000, km: (i * 911) % 200000, annee: 2005 + i % 20, carburant: ['Benzina', 'Diesel', 'Ibrida'][i % 3], boite: 'Manuale', puissance_kw: 51, puissance_cv: 69,
      commune: ['Torino', 'Milano', 'Bologna', 'Roma'][i % 4], vendeur: i % 3 ? 'Particulier' : 'Professionnel', nb_photos: 10,
      photos: Array.from({ length: 10 }, (_, k) => `https://images.sbito.it/api/v1/sbt-ads-images-pro/images/${id}/foto-di-esempio-${k}`),
      description: frase.repeat(8) + '\nChiamare [tél. masqué]', caracteristiques: Object.fromEntries(Array.from({ length: 16 }, (_, k) => ['Caratteristica ' + k, 'Valore ' + k])),
      vue_le: '2026-12-19T10:00:00Z',
      ...(full ? { complete_le: '2026-12-19T10:05:00Z', fiche_technique: Object.fromEntries(Array.from({ length: 14 }, (_, k) => ['Voce ' + k, 'Dato ' + k])), equipements: Array.from({ length: 15 }, (_, k) => 'Accessorio ' + k) } : {})
    };
  }
  const pages = {}; for (let p = 1; p <= Math.ceil(n / 30); p++) pages[p] = 1;
  await chrome.storage.local.clear();
  await chrome.storage.local.set({ ...out, current: key, ['search:' + key]: { key, url: 'https://www.subito.it' + key, titre: 'Auto usate in Italia (esempio)', total: n * 10, totalPages, pages, ids, at: 1 } });
}
// Le stesse scritture di content.js quando il percorso automatico legge una scheda.
async function crawlStep(i) {
  const s = chrome.storage.local, k = 'ad:' + (700000001 + i * 2), ad = (await s.get(k))[k];
  await s.set({ [k]: { ...ad, complete_le: new Date().toISOString(), titre: ad.titre + ' letto' } });
  await s.set({ event: { kind: 'detail', id: ad.id, at: Date.now() } });
  await s.set({ crawl: { id: 'x', active: true, page: 3, queue: [], step: i } });
  await s.set({ crawlStatus: { k: 'detail', page: 3, total: 99, left: 30 - i } });
}
const frame = 'new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))';

async function panel(chrome, n) {
  const t = await chrome.tab(chrome.panel); await sleep(400);
  await t.ev(`(${seed})(${n}, 18906)`); await sleep(400);

  const opens = [];
  for (let i = 0; i < 3; i++) {
    await t.go('about:blank'); await t.go(chrome.panel);
    opens.push(await t.ev(`new Promise(r => { const f = () => document.querySelector('#list .ad') && /\\d/.test(document.querySelector('#size').textContent) ? requestAnimationFrame(() => setTimeout(() => r(performance.now()), 0)) : setTimeout(f, 5); f(); })`));
  }
  await sleep(1200);
  await t.gc(); const still = await t.metrics();

  // Percorso automatico: 10 schede lette di seguito.
  await t.ev(`(${crawlStep})(0)`); await sleep(1500);
  const a = await t.metrics();
  for (let i = 1; i <= 10; i++) { await t.ev(`(${crawlStep})(${i})`); await sleep(350 + n / 25); }
  await sleep(1000);
  const b = await t.metrics();
  const title = await t.ev(`document.querySelector('#noticeText').textContent`), full = await t.ev(`document.querySelector('#sFull').textContent`);
  if (!title.includes('letto') || full !== `${n / 2 + 11}/${n}`) throw new Error('Il pannello non segue il percorso: ' + title + ' ' + full);

  if (!await t.ev('!CarnetExport.aiLength || CarnetExport.aiLength(scoped(), aiOptions()) === aiText().length')) throw new Error('La lunghezza stimata del testo IA non è esatta');

  // Blocco più lungo: un battito regolare e il buco più grande tra due battiti. `longtask` non vede il lavoro avviato dalle risposte di chrome.storage.
  await t.ev(`window.gap = 0; window.beat = performance.now(); window.timer = setInterval(() => { const n = performance.now(); gap = Math.max(gap, n - beat); beat = n; }, 4); 1`);
  await sleep(300); await t.ev('gap = 0');
  for (let i = 11; i <= 14; i++) { await t.ev(`(${crawlStep})(${i})`); await sleep(350 + n / 25); }
  const longest = await t.ev('clearInterval(timer), gap');

  // Ricerca: ogni tasto, dal tasto allo schermo.
  const key = await t.ev(`(async () => { const q = document.querySelector('#q'), ts = []; for (const v of ['t','to','toy','toyo','toyot','toyota','']) { const t0 = performance.now(); q.value = v; q.dispatchEvent(new Event('input')); await ${frame}; ts.push(performance.now() - t0); await new Promise(r => setTimeout(r, 250)); } return Math.max(...ts); })()`);
  const question = await t.ev(`(async () => { const q = document.querySelector('#question'), t0 = performance.now(); q.value = 'Quale scegliere?'; q.dispatchEvent(new Event('change')); await ${frame}; return performance.now() - t0; })()`);
  await t.close();
  return { open: opens.sort((x, y) => x - y)[1], step: (b.TaskDuration - a.TaskDuration) * 100, longest, key, question, nodes: still.Nodes, heap: still.JSHeapUsedSize / 1048576 };
}

// Una pagina di risultati che cambia di continuo (pubblicità, scorrimento): quanto costa l'estensione a ogni lettura.
async function page(chrome) {
  const ad = i => `https://www.subito.it/auto/auto-prova-60000${1000 + i}.htm`;
  const ads = Array.from({ length: 33 }, (_, i) => ({ urls: { default: ad(i) }, subject: 'Auto prova ' + i, body: 'Descrizione di prova. '.repeat(40), date: '2026-12-19', geo: {}, images: Array.from({ length: 12 }, (_, k) => ({ cdnBaseUrl: 'https://images.sbito.it/foto/' + i + '/' + k })), features: Object.fromEntries(Array.from({ length: 18 }, (_, k) => ['/c' + k, { uri: '/c' + k, label: 'C' + k, values: [{ key: String(k), value: 'Valore ' + k }] }])), advertiser: {} }));
  const html = `<!doctype html><body><h1>Auto prova</h1><main>${ads.map((_, i) => `<a href="${ad(i)}">a</a>`).join('')}</main><p id="pub"></p><script>const f={memoizedProps:{originalList:${JSON.stringify(ads)},items:{totalPages:2,total:66}}};document.querySelectorAll('a').forEach(a=>a['__reactFiber$x']={return:f});</script>`;
  const t = await chrome.tab('https://www.subito.it/annunci-italia/vendita/auto/', u => u.pathname.startsWith('/annunci-') ? html : '');
  await sleep(2500);
  await t.ev(`window.asks = 0; addEventListener('message', e => e.data?.type === 'carnet-auto:ask' && asks++); setInterval(() => { pub.replaceChildren(document.createElement('i')); }, 50); 1`);
  await sleep(500); const a = await t.metrics(), n0 = await t.ev('asks'); await sleep(4000); const b = await t.metrics(), n1 = await t.ev('asks');
  await t.close();
  return { scan: (b.TaskDuration - a.TaskDuration) * 1000 / Math.max(1, n1 - n0) };
}

const NAMES = { open: 'Apertura del pannello (ms)', step: 'Lavoro per scheda letta (ms)', longest: 'Blocco più lungo (ms)', key: 'Ricerca, tasto peggiore (ms)', question: 'Modifica della domanda (ms)', nodes: 'Nodi del DOM', heap: 'Memoria JS (MB)', scan: 'Rilettura della lista (ms)' };
(async () => {
  const chrome = await launch(EXT), res = {}; let ok = true;
  const stop = setTimeout(() => { console.error('Tempo scaduto'); chrome.kill(); process.exit(1); }, 180000);
  try {
    for (const n of [1000, 5000]) res[n] = await panel(chrome, n);
    res.page = await page(chrome);
    for (const [k, r] of Object.entries(res)) {
      console.log(k === 'page' ? '\nPagina di Subito (finta)' : `\nQuaderno con ${k} annunci, 18906 pagine di risultati`);
      for (const [m, v] of Object.entries(r)) { const good = v <= LIMITS[k][m]; ok &&= good; console.log(`  ${good ? 'ok  ' : 'NO  '}${NAMES[m].padEnd(32)}${v.toFixed(v < 10 ? 1 : 0).padStart(8)}   limite ${LIMITS[k][m]}`); }
    }
    if (chrome.errors.length) { ok = false; console.log('\nErrori JavaScript:', chrome.errors); }
    if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(res, null, 2));
  } finally { clearTimeout(stop); await chrome.close(); }
  console.log(ok ? '\nTutto nei limiti.' : '\nUn limite è superato.'); process.exit(ok ? 0 : 1);
})().catch(e => { console.error('ERRORE', e.message); process.exit(1); });
