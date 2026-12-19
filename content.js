// Enregistre la page ouverte. Aucune navigation ni requête automatique.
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
    });
  });

  let detailSig = '';
  function scan() {
    if (!alive()) return observer.disconnect();
    if (location.href !== seenHref) { seenHref = location.href; changedAt = Date.now(); }
    if (P.idOf(location.href)) {
      const r = P.fromDetail(document, location.href);
      const sig = r && JSON.stringify([r.ad.id, r.ad.fiche_technique, r.ad.equipements, r.ad.description]);
      if (r && sig !== detailSig) { detailSig = sig; serial(async () => { await saveAds([r]); await event({ kind: 'detail', id: r.ad.id }); }); }
    } else window.postMessage({ type: 'carnet-auto:ask' }, location.origin);
  }
  function schedule(ms = 500) { timer ??= setTimeout(() => { timer = null; scan(); }, ms); }
  const observer = new MutationObserver(() => schedule());
  observer.observe(document.body, { childList: true, subtree: true });
  schedule(300);
})();
