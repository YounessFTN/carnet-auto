// Enregistre la page ouverte et, seulement si on le lance depuis le panneau, parcourt les pages de résultats puis les fiches.
(() => {
  const P = CarnetParse, store = chrome.storage.local;
  let lastKey = '', lastSig = '', changedAt = 0, seenHref = '', timer = null, busy = Promise.resolve();
  const alive = () => !!chrome.runtime?.id;
  const serial = fn => (busy = busy.then(fn).catch(e => alive() && console.warn('[Carnet Auto]', e)));

  function where() {
    const u = new URL(location.href), page = Number(u.searchParams.get('o')) || 1;
    u.searchParams.delete('o'); u.hash = ''; u.searchParams.sort();
    return { page, key: u.pathname + u.search, url: u.href };
  }
  async function saveAds(items) {
    const keys = items.map(i => 'ad:' + i.ad.id), old = await store.get(keys), out = {};
    let added = 0;
    for (const { ad, fallback } of items) {
      const k = 'ad:' + ad.id, prev = out[k] || old[k];
      if (!prev) added++;
      const next = { ...fallback, ...prev, ...ad, vue_le: new Date().toISOString() };
      if (prev?.complete_le && !ad.complete_le && (prev.description || '').length > (ad.description || '').length) next.description = prev.description;
      if (prev?.prix_eur && ad.prix_eur && prev.prix_eur !== ad.prix_eur) next.ancien_prix_eur = prev.prix_eur;
      out[k] = next;
    }
    await store.set(out);
    return added;
  }
  const event = e => store.set({ event: { ...e, at: Date.now() } });

  // --- Parcours automatique : une page à la fois, dans l'onglet où il a été lancé.
  const PAUSE = 3000, PATIENCE = 15000, MAX_MISSES = 3, MARK = 'carnet-auto:crawl';
  let advanceTimer = null;
  const status = (k, d = {}) => store.set({ crawlStatus: { k, ...d } });
  async function getCrawl() {
    const { crawl: c, crawlStop } = await store.get(['crawl', 'crawlStop']);
    return c?.active && crawlStop !== c.id && sessionStorage.getItem(MARK) === c.id ? c : null;
  }
  const later = fn => { clearTimeout(advanceTimer); advanceTimer = setTimeout(() => { advanceTimer = null; serial(fn); }, PAUSE); };
  async function visit(url) {
    const u = new URL(url, location.href);
    if (u.protocol === 'https:' && u.hostname === 'www.subito.it' && await getCrawl()) location.href = u.href;
  }
  async function finish(c, k) {
    await store.set({ crawl: { ...c, active: false, queue: [] } });
    await status(k, { pages: c.pagesRead, details: c.read });
    await event({ kind: 'crawl', k, pages: c.pagesRead, details: c.read });
  }
  async function advance() {
    const c = await getCrawl();
    if (!c) return;
    const next = c.queue.shift();
    c.step++; c.currentDetail = next?.id || null;
    if (next) {
      await store.set({ crawl: c });
      await status('detail', { page: c.page, total: c.totalPages, left: c.queue.length + 1 });
      return visit(next.url);
    }
    if (c.page >= c.totalPages) return finish(c, 'done');
    c.page++; c.waiting = true;
    const u = new URL(c.baseUrl);
    if (c.page > 1) u.searchParams.set('o', c.page);
    await store.set({ crawl: c });
    await status('open', { page: c.page, total: c.totalPages });
    return visit(u.href);
  }
  async function beginPage(payload, w) {
    const c = await getCrawl();
    if (!c?.waiting || c.baseKey !== w.key || c.page !== w.page) return;
    const found = new Map(payload.ads.map(a => [P.idOf(a.url), a.url]).filter(([id]) => id));
    const known = await store.get([...found.keys()].map(id => 'ad:' + id));
    c.waiting = false; c.step++; c.pagesRead++; c.misses = 0;
    c.totalPages = payload.totalPages || c.totalPages || w.page;
    // Une fiche déjà complète n'est pas rouverte : relancer le parcours reprend là où il s'était arrêté.
    c.queue = [...found].filter(([id]) => !known['ad:' + id]?.complete_le).map(([id, url]) => ({ id, url }));
    await store.set({ crawl: c });
    await status('list', { page: c.page, total: c.totalPages, left: c.queue.length });
    later(advance);
  }
  async function detailRead(id) {
    const c = await getCrawl();
    if (c?.currentDetail !== id) return;
    c.read++; c.misses = 0;
    await store.set({ crawl: c });
    await advance();
  }
  // Une fiche illisible est passée ; plusieurs de suite, ou une liste absente, arrêtent le parcours au lieu d'insister.
  async function watch() {
    const step = (await getCrawl())?.step;
    if (step == null) return;
    setTimeout(() => serial(async () => {
      const c = await getCrawl();
      if (!c || c.step !== step || advanceTimer) return;
      c.misses++;
      if (c.waiting || c.misses >= MAX_MISSES) return finish(c, 'blocked');
      await store.set({ crawl: c });
      await advance();
    }), PATIENCE);
  }
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg?.type !== 'carnet-auto:start') return;
    serial(async () => {
      const w = where(), id = crypto.randomUUID();
      sessionStorage.setItem(MARK, id);
      await store.set({ crawl: { id, active: true, baseUrl: w.url, baseKey: w.key, page: w.page, totalPages: null, queue: [], currentDetail: null, waiting: true, step: 0, misses: 0, pagesRead: 0, read: 0 } });
      await status('start');
      lastKey = ''; lastSig = ''; schedule(500);
      await watch();
    });
    respond({ ok: true });
  });

  window.addEventListener('message', e => {
    if (e.source !== window || e.data?.type !== 'carnet-auto:list' || e.data.href !== location.href || !e.data.payload) return;
    const { payload } = e.data;
    if (payload.loading || !Array.isArray(payload.ads) || !payload.ads.length) return;
    const w = where(), pos = w.key + '#' + w.page, sig = payload.ads.map(a => a.url).join();
    if (pos === lastKey && sig === lastSig) return;
    // L'adresse change avant la liste : on attend la nouvelle liste pour ne pas mal numéroter la page.
    if (pos !== lastKey && sig === lastSig && Date.now() - changedAt < 8000) return schedule(700);
    lastKey = pos; lastSig = sig;
    serial(async () => {
      const ads = payload.ads.map(P.fromList).filter(Boolean);
      const added = await saveAds(ads.map(ad => ({ ad })));
      const k = 'search:' + w.key, s = (await store.get(k))[k] || { key: w.key, url: w.url, pages: {}, ids: [] };
      s.titre = (document.querySelector('h1')?.textContent || document.title).trim();
      s.total = payload.total ?? s.total; s.totalPages = payload.totalPages ?? s.totalPages;
      s.pages[w.page] = Date.now(); s.ids = [...new Set([...s.ids, ...ads.map(a => a.id)])]; s.at = Date.now();
      await store.set({ [k]: s, current: w.key });
      await event({ kind: 'list', page: w.page, added, read: ads.length });
      await beginPage(payload, w);
    });
  });

  let detailSig = '';
  function scan() {
    if (!alive()) return observer.disconnect();
    if (location.href !== seenHref) { seenHref = location.href; changedAt = Date.now(); }
    if (P.idOf(location.href)) {
      const r = P.fromDetail(document, location.href);
      const sig = r && JSON.stringify([r.ad.id, r.ad.fiche_technique, r.ad.equipements, r.ad.description]);
      if (r && sig !== detailSig) { detailSig = sig; serial(async () => { await saveAds([r]); await event({ kind: 'detail', id: r.ad.id }); if ((await getCrawl())?.currentDetail === r.ad.id) later(() => detailRead(r.ad.id)); }); }
    } else {
      const w = where();
      window.postMessage({ type: 'carnet-auto:ask', known: w.key + '#' + w.page === lastKey ? lastSig : '' }, location.origin);
    }
  }
  function schedule(ms = 500) { timer ??= setTimeout(() => { timer = null; scan(); }, ms); }
  const observer = new MutationObserver(() => schedule());
  observer.observe(document.body, { childList: true, subtree: true });
  schedule(300);
  serial(watch);
})();
