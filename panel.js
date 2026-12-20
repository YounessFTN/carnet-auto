const $ = id => document.getElementById(id), store = chrome.storage.local;
let nf; const eur = n => nf.format(n) + ' €';
// Langue choisie dans le panneau, sinon celle du navigateur : français s'il est en français, italien dans les autres cas.
let lang = (navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : 'it', T = CarnetI18n[lang];
const isDefaultQ = q => !q.trim() || Object.values(CarnetI18n).some(l => l.defaultQ === q.trim());
let ads = {}, searches = {}, crawl = null, crawlStatus = null, raw = {}, scope = null, follow = true, filter = 'all', limit = 30, shown = 0, seenPages = null, countAnim;

// Le carnet n'est lu en entier qu'à l'ouverture ; ensuite, seules les valeurs modifiées sont appliquées.
function apply(entries) {
  for (const [k, v] of entries) {
    const [into, id] = k.startsWith('ad:') ? [ads, k.slice(3)] : k.startsWith('search:') ? [searches, k.slice(7)] : [raw, k];
    if (v === undefined) delete into[id]; else into[id] = v;
  }
  crawl = raw.crawl?.active && raw.crawlStop !== raw.crawl.id ? raw.crawl : null;
  crawlStatus = raw.crawl?.active && !crawl ? { k: 'stopped' } : raw.crawlStatus;
}
const search = () => searches[scope];
const scoped = () => search() ? search().ids.map(i => ads[i]).filter(Boolean) : Object.values(ads);
const median = xs => { xs = xs.filter(Number.isFinite).sort((a, b) => a - b); const m = xs.length >> 1; return xs.length ? Math.round(xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2) : null; };
const pageUrl = n => { const u = new URL(search().url); if (n > 1) u.searchParams.set('o', n); return u.href; };
// Un clic = une page ouverte dans l'onglet actif, comme un lien ordinaire.
const open = async url => {
  const u = new URL(url); if (u.protocol !== 'https:' || u.hostname !== 'www.subito.it') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // On ne remplace jamais un onglet qui n'est pas sur Subito.
  if (tab?.url?.startsWith('https://www.subito.it/')) chrome.tabs.update(tab.id, { url: u.href }); else chrome.tabs.create({ url: u.href });
};

function countTo(n) {
  cancelAnimationFrame(countAnim); const from = shown, t0 = performance.now(); shown = n;
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || from === n) { $('count').textContent = nf.format(n); return; }
  (function f(t) { const p = Math.min(1, Math.max(0, (t - t0) / 800)), e = 1 - (1 - p) ** 3; $('count').textContent = nf.format(Math.round(from + (n - from) * e)); if (p < 1) countAnim = requestAnimationFrame(f); })(t0);
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

// Seuls les boutons visibles existent : une recherche large compte près de 19 000 pages.
const ROW = 42, pageBox = $('pages'), pageGrid = pageBox.appendChild(el('div')), pageButtons = new Map();
let pageView = { total: 0, read: {}, fresh: new Set() };
function renderPages() {
  const { total, read, fresh } = pageView, cols = Math.max(1, Math.floor(pageBox.clientWidth / ROW)), rows = Math.ceil(total / cols);
  pageGrid.style.height = Math.max(0, rows * ROW - 6) + 'px';
  const top = Math.min(pageBox.scrollTop, Math.max(0, rows * ROW - pageBox.clientHeight));
  const first = Math.max(0, Math.floor(top / ROW) - 3), last = Math.min(total, (first + 11) * cols), from = first * cols + 1;
  pageGrid.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`; pageGrid.style.paddingTop = first * ROW + 'px';
  for (const [n, b] of pageButtons) if (n < from || n > last) { b.remove(); pageButtons.delete(n); }
  let at = pageGrid.firstChild;
  for (let n = from; n <= last; n++) {
    let b = pageButtons.get(n); const done = !!read[n];
    if (!b) { b = el('button', '', n); b.onclick = () => open(pageUrl(n)); pageButtons.set(n, b); }
    if (b === at) at = at.nextSibling; else pageGrid.insertBefore(b, at);
    b.className = done ? (fresh.has(String(n)) ? 'read new' : 'read') : ''; b.setAttribute('aria-label', T.pageAria(n, done));
  }
}
pageBox.addEventListener('scroll', renderPages, { passive: true });
new ResizeObserver(renderPages).observe(pageBox);

let scopeSig = '';
function renderScope(s) {
  const list = Object.values(searches).sort((a, b) => b.at - a.at), sig = JSON.stringify([T.allSaved, ...list.map(x => [x.key, x.titre])]);
  if (sig !== scopeSig) { scopeSig = sig; $('scope').replaceChildren(...list.map(x => new Option(x.titre, x.key)), new Option(T.allSaved, '*')); }
  $('scope').value = s ? scope : '*';
}
function render() {
  const s = search(), list = scoped(), full = list.filter(a => a.complete_le).length;
  renderScope(s);
  countTo(list.length);
  $('countOf').textContent = T.countOf(list.length, s?.total ? nf.format(s.total) : null);
  $('pagesBox').hidden = !s;
  let p = 0;
  if (s) {
    const done = Object.keys(s.pages), read = done.length, tp = done.reduce((m, n) => Math.max(m, n), s.totalPages || 1); p = read / tp;
    const before = seenPages?.key === s.key ? seenPages.set : new Set(done);
    pageView = { total: tp, read: s.pages, fresh: new Set(done.filter(n => !before.has(n))) }; renderPages();
    seenPages = { key: s.key, set: new Set(done) };
    $('pagesCount').textContent = T.pagesCount(read, tp);
    let next = 1; while (s.pages[next]) next++; if (next > tp) next = undefined;
    $('nextPage').disabled = !next; $('nextPage').textContent = T.nextPage(next); $('nextPage').onclick = () => next && open(pageUrl(next));
  } else p = list.length ? full / list.length : 0;
  const road = $('road'), old = road.style.getPropertyValue('--p'); road.style.setProperty('--p', p); road.setAttribute('aria-valuenow', Math.round(p * 100));
  if (old !== String(p)) { road.classList.remove('move'); void road.offsetWidth; road.classList.add('move'); }
  const mp = median(list.map(a => a.prix_eur)), mk = median(list.map(a => a.km));
  $('sPrice').textContent = mp == null ? '–' : eur(mp); $('sKm').textContent = mk == null ? '–' : nf.format(mk); $('sFull').textContent = list.length ? `${full}/${list.length}` : '–';
  renderCrawl(); renderList(); size();
}
function renderCrawl(st = crawlStatus) {
  $('startCrawl').hidden = !!crawl; $('stopCrawl').hidden = !crawl;
  $('crawlStatus').textContent = T.crawl[st?.k]?.(st) || T.crawl.idle();
}
// Une ligne déjà affichée est gardée telle quelle : ni photo rechargée, ni animation rejouée. Une photo en échec est retentée au prochain affichage.
let cards = new Map();
function card(a, i) {
  const b = el('button', 'ad'); b.style.setProperty('--i', Math.min(i, 12)); b.onclick = () => open(a.url);
  const ph = el('span', 'ph'); if (a.photos?.[0]?.startsWith('https://images.sbito.it/')) { const im = el('img'); im.loading = 'lazy'; im.alt = ''; im.src = a.photos[0].split('?')[0] + '?rule=large-fixed-card-2x-auto'; im.onerror = () => { im.remove(); cards.delete(a.id); }; ph.append(im); }
  const d = el('span'); d.append(el('span', 't', a.titre || a.id)); const l = el('span'); l.append(el('span', 'p', a.prix_eur != null ? eur(a.prix_eur) : T.noPrice), el('span', a.complete_le ? 'tag full' : 'tag', a.complete_le ? T.tagFull : T.tagShort));
  d.append(l, el('span', 'm', [a.annee, a.km != null && nf.format(a.km) + ' km', a.carburant, a.commune].filter(Boolean).join(' · '))); b.append(ph, d); return b;
}
function renderList() {
  const q = $('q').value.trim().toLowerCase();
  const rows = scoped().filter(a => filter === 'all' || (filter === 'full') === !!a.complete_le)
    .filter(a => !q || [a.titre, a.marque, a.modele, a.version, a.commune, a.carburant].join(' ').toLowerCase().includes(q));
  const box = $('list'), old = cards; cards = new Map();
  rows.slice(0, limit).forEach((a, i) => { const c = old.get(a.id); cards.set(a.id, c && c.a === a && c.T === T ? c : { a, T, node: card(a, i) }); });
  const want = [...cards.values()].map(c => c.node); if (!want.length) want.push(el('p', 'empty', Object.keys(ads).length ? T.noMatch : T.empty));
  const keep = new Set(want); for (const n of [...box.children]) if (!keep.has(n)) n.remove();
  want.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  $('more').hidden = rows.length <= limit;
  const todo = rows.find(a => !a.complete_le); $('nextAd').disabled = !todo; $('nextAd').onclick = () => todo && open(todo.url);
}
const aiOptions = () => ({ question: $('question').value || T.defaultQ, t: T, desc: $('desc').checked, source: search()?.titre });
const aiText = () => CarnetExport.ai(scoped(), aiOptions());
function size() {
  const list = scoped(), n = list.length, t = n ? Math.round(CarnetExport.aiLength(list, aiOptions()) / 3.5 / 1000) : 0;
  $('size').textContent = !n ? T.sizeNone : T.size(nf.format(Math.max(1, t) * 1000)) + (t > 150 ? T.sizeLong : '');
  for (const b of [$('copy'), ...document.querySelectorAll('[data-x]')]) b.disabled = !n;
}
function notice(tag, text, on = true) { const n = $('notice'); $('noticeTag').textContent = tag; $('noticeText').textContent = text; n.classList.toggle('on', on); n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }
function say(e) { if (!e) return; lastNotice = () => say(e); if (e.kind === 'crawl') notice(T.crawlTag, T.crawl[e.k](e)); else if (e.kind === 'detail') notice(...T.detail(ads[e.id]?.titre)); else notice(...T.page(e.page, e.added, e.read)); }

$('copy').onclick = async () => { const b = $('copy'); try { await navigator.clipboard.writeText(aiText()); b.textContent = T.copied; b.classList.add('ok'); } catch { b.textContent = T.copyFailed; } setTimeout(() => { b.textContent = T.ui.copy; b.classList.remove('ok'); }, 2500); };
document.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
  const x = b.dataset.x, body = x === 'md' ? aiText() : CarnetExport[x](scoped(), T);
  const a = el('a'); a.href = URL.createObjectURL(new Blob([body], { type: { md: 'text/markdown', csv: 'text/csv', json: 'application/json' }[x] + ';charset=utf-8' }));
  a.download = `carnet-auto-${new Date().toISOString().slice(0, 10)}.${x}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});
$('startCrawl').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith('https://www.subito.it/annunci-')) return renderCrawl({ k: 'notResults' });
  // Sans réponse, la page était ouverte avant l'installation : il faut la recharger.
  try { await chrome.tabs.sendMessage(tab.id, { type: 'carnet-auto:start' }); follow = true; } catch { renderCrawl({ k: 'reload' }); }
};
$('stopCrawl').onclick = () => crawl && store.set({ crawlStop: crawl.id });
$('scope').onchange = e => { scope = e.target.value; follow = scope !== '*'; limit = 30; render(); };
$('q').oninput = () => { limit = 30; renderList(); };
document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; limit = 30; document.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderList(); });
$('more').onclick = () => { limit += 30; renderList(); };
$('desc').onchange = () => { size(); store.set({ 'pref:desc': $('desc').checked }); };
$('question').onchange = () => { size(); store.set({ 'pref:question': $('question').value }); };
$('clear').onclick = () => $('dlg').showModal();
$('dlg').onclose = async () => { if ($('dlg').returnValue !== 'yes') return; scope = '*'; follow = true; $('dlg').returnValue = ''; const all = await store.get(null); await store.remove(Object.keys(all).filter(k => !k.startsWith('pref:'))); lastNotice = () => notice(...T.emptied, false); lastNotice(); };

// Change la langue de toute l'interface ; une question personnalisée n'est jamais remplacée.
let lastNotice = () => { $('noticeTag').textContent = T.ready[0]; $('noticeText').textContent = T.ready[1]; };
function setLang(l) {
  lang = CarnetI18n[l] ? l : lang; T = CarnetI18n[lang]; nf = new Intl.NumberFormat(T.locale, { useGrouping: 'always' });
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = T.ui[e.dataset.t]);
  document.querySelectorAll('[data-aria]').forEach(e => e.setAttribute('aria-label', T.ui[e.dataset.aria]));
  document.querySelectorAll('[data-ph]').forEach(e => e.placeholder = T.ui[e.dataset.ph]);
  document.querySelectorAll('[data-lang]').forEach(e => e.setAttribute('aria-pressed', e.dataset.lang === lang));
  if (isDefaultQ($('question').value)) $('question').value = T.defaultQ;
  lastNotice();
}
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { if (b.dataset.lang === lang) return; setLang(b.dataset.lang); store.set({ 'pref:lang': lang }); render(); });
setLang(lang);

// `queued` garde les changements reçus pendant la lecture initiale.
let t, queued = [], ready = false;
store.onChanged.addListener(c => {
  if (Object.keys(c).every(k => k.startsWith('pref:'))) return;
  const entries = Object.entries(c).map(([k, v]) => [k, v.newValue]);
  if (ready) apply(entries); else queued.push(...entries);
  const ev = c.event?.newValue, cur = c.current?.newValue;
  if (cur && follow) scope = cur;
  if (ev) pending = ev;
  if (ready) refresh();
});
let pending = null;
const refresh = () => { clearTimeout(t); t = setTimeout(() => { render(); say(pending); pending = null; }, 120); };
store.get(null).then(all => {
  apply(Object.entries(all)); apply(queued); ready = true; scope = raw.current || '*'; $('question').value = all['pref:question'] || ''; setLang(all['pref:lang']); $('desc').checked = all['pref:desc'] !== false; render();
  if (pending) refresh(); queued = [];
});
