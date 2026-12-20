// Tourne dans la page : lit la liste déjà affichée par le site. N'envoie aucune requête réseau.
(() => {
  const AD = /-(\d{6,})\.htm$/;
  function findList() {
    const links = [...document.querySelectorAll('a[href*=".htm"]')].filter(a => AD.test(a.pathname)).slice(0, 12);
    for (const el of links) {
      const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
      let f = key && el[key], list = null, items = null;
      for (let i = 0; f && i < 80; i++, f = f.return) {
        const p = f.memoizedProps;
        if (!p || typeof p !== 'object') continue;
        if (!list && Array.isArray(p.originalList)) list = p.originalList;
        if (!items && p.items && typeof p.items === 'object' && p.items.totalPages != null) items = p.items;
        if (!list && Array.isArray(p.items?.originalList)) list = p.items.originalList;
        if (list && items) break;
      }
      if (list) return { list, items };
    }
    return null;
  }
  // Ne transmet ni téléphone, ni identifiant, ni nom de particulier.
  function slim(entry) {
    const a = entry?.item || entry;
    if (!a?.urls?.default || !a.features) return null;
    const adv = a.advertiser || {};
    return {
      url: a.urls.default, subject: a.subject, body: a.body, date: a.date,
      category: a.category?.label, geo: a.geo,
      images: (a.images || []).map(i => i.cdnBaseUrl).filter(Boolean),
      features: Object.values(a.features).map(f => ({ uri: f.uri, label: f.label, values: (f.values || []).map(v => ({ key: v.key, value: v.value, label: v.label })) })),
      pro: !!adv.company, shop: adv.company ? (adv.shopName || '') : ''
    };
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.data?.type !== 'carnet-auto:ask') return;
    let payload = null;
    try {
      const r = findList();
      // Liste déjà enregistrée : inutile de la copier et de la renvoyer.
      if (r && e.data.known && r.list.map(x => x?.item || x).filter(a => a?.urls?.default && a.features).map(a => a.urls.default).join() === e.data.known) return;
      if (r) payload = {
        total: r.items?.total ?? null, totalPages: r.items?.totalPages ?? null, loading: !!r.items?.loading,
        ads: JSON.parse(JSON.stringify(r.list.map(slim).filter(Boolean)))
      };
    } catch (err) { console.warn('[Carnet Auto]', err); }
    window.postMessage({ type: 'carnet-auto:list', href: location.href, payload }, location.origin);
  });
})();
