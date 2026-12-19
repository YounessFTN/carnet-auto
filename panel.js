const $ = id => document.getElementById(id), store = chrome.storage.local;
const nf = new Intl.NumberFormat('fr-FR'), eur = n => nf.format(n) + ' €';
const DEFAULT_Q = "Analyse ces voitures d'occasion. Classe les 10 meilleures affaires en comparant prix, kilométrage, année et puissance aux modèles similaires de la liste. Pour chacune, indique les points forts, les risques mentionnés dans la description et les questions à poser au vendeur. Signale aussi les annonces suspectes.";
let ads = {}, searches = {}, scope = null, follow = true, filter = 'all', limit = 30, shown = 0, seenPages = null, countAnim;

async function load() {
  const all = await store.get(null); ads = {}; searches = {};
  for (const [k, v] of Object.entries(all)) { if (k.startsWith('ad:')) ads[k.slice(3)] = v; else if (k.startsWith('search:')) searches[v.key] = v; }
  return all;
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

function render() {
  const s = search(), list = scoped(), full = list.filter(a => a.complete_le).length;
  $('scope').replaceChildren(...Object.values(searches).sort((a, b) => b.at - a.at).map(x => new Option(x.titre, x.key)), new Option('Toutes les annonces enregistrées', '*'));
  $('scope').value = s ? scope : '*';
  countTo(list.length);
  $('countOf').textContent = s?.total ? `sur ${nf.format(s.total)} annonces` : list.length > 1 ? 'annonces enregistrées' : 'annonce enregistrée';
  $('pagesBox').hidden = !s;
  let p = 0;
  if (s) {
    const tp = Math.max(s.totalPages || 1, ...Object.keys(s.pages).map(Number)), read = Object.keys(s.pages).length; p = read / tp;
    const before = seenPages?.key === s.key ? seenPages.set : new Set(Object.keys(s.pages));
    $('pages').replaceChildren(...Array.from({ length: tp }, (_, i) => {
      const n = i + 1, done = !!s.pages[n], b = el('button', done ? 'read' + (before.has(String(n)) ? '' : ' new') : '', n);
      b.setAttribute('aria-label', `Page ${n}, ${done ? 'enregistrée' : 'à ouvrir'}`); b.onclick = () => open(pageUrl(n)); return b;
    }));
    seenPages = { key: s.key, set: new Set(Object.keys(s.pages)) };
    $('pagesCount').textContent = `${read} sur ${tp}`;
    const next = Array.from({ length: tp }, (_, i) => i + 1).find(n => !s.pages[n]);
    $('nextPage').disabled = !next; $('nextPage').textContent = next ? `Ouvrir la page ${next}` : 'Toutes les pages sont enregistrées'; $('nextPage').onclick = () => next && open(pageUrl(next));
  } else p = list.length ? full / list.length : 0;
  const road = $('road'), old = road.style.getPropertyValue('--p'); road.style.setProperty('--p', p); road.setAttribute('aria-valuenow', Math.round(p * 100));
  if (old !== String(p)) { road.classList.remove('move'); void road.offsetWidth; road.classList.add('move'); }
  const mp = median(list.map(a => a.prix_eur)), mk = median(list.map(a => a.km));
  $('sPrice').textContent = mp == null ? '–' : eur(mp); $('sKm').textContent = mk == null ? '–' : nf.format(mk); $('sFull').textContent = list.length ? `${full}/${list.length}` : '–';
  renderList(); size();
}
function renderList() {
  const q = $('q').value.trim().toLowerCase();
  const rows = scoped().filter(a => filter === 'all' || (filter === 'full') === !!a.complete_le)
    .filter(a => !q || [a.titre, a.marque, a.modele, a.version, a.commune, a.carburant].join(' ').toLowerCase().includes(q));
  $('list').replaceChildren(...rows.slice(0, limit).map((a, i) => {
    const b = el('button', 'ad'); b.style.setProperty('--i', Math.min(i, 12)); b.onclick = () => open(a.url);
    const ph = el('span', 'ph'); if (a.photos?.[0]?.startsWith('https://images.sbito.it/')) { const im = el('img'); im.loading = 'lazy'; im.alt = ''; im.src = a.photos[0].split('?')[0] + '?rule=large-fixed-card-2x-auto'; im.onerror = () => im.remove(); ph.append(im); }
    const d = el('span'); d.append(el('span', 't', a.titre || a.id)); const l = el('span'); l.append(el('span', 'p', a.prix_eur != null ? eur(a.prix_eur) : 'Prix non indiqué'), el('span', a.complete_le ? 'tag full' : 'tag', a.complete_le ? 'Fiche complète' : 'Résumé'));
    d.append(l, el('span', 'm', [a.annee, a.km != null && nf.format(a.km) + ' km', a.carburant, a.commune].filter(Boolean).join(' · '))); b.append(ph, d); return b;
  }));
  if (!rows.length) $('list').append(el('p', 'empty', Object.keys(ads).length ? 'Aucune annonce ne correspond à ce filtre.' : 'Ouvrez une page de résultats sur Subito.it : ses annonces apparaîtront ici.'));
  $('more').hidden = rows.length <= limit;
  const todo = rows.find(a => !a.complete_le); $('nextAd').disabled = !todo; $('nextAd').onclick = () => todo && open(todo.url);
}
const aiText = () => CarnetExport.ai(scoped(), { question: $('question').value || DEFAULT_Q, desc: $('desc').checked, source: search()?.titre });
function size() {
  const n = scoped().length, t = n ? Math.round(aiText().length / 3.5 / 1000) : 0;
  $('size').textContent = !n ? 'Enregistrez au moins une page pour activer les exports.' : `Environ ${nf.format(Math.max(1, t))} 000 tokens.` + (t > 150 ? " C'est long pour beaucoup d'IA : retirez les descriptions ou joignez le CSV." : '');
  for (const b of [$('copy'), ...document.querySelectorAll('[data-x]')]) b.disabled = !n;
}
function notice(tag, text, on = true) { const n = $('notice'); $('noticeTag').textContent = tag; $('noticeText').textContent = text; n.classList.toggle('on', on); n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }
function say(e) { if (!e) return; if (e.kind === 'detail') notice('FICHE', `${ads[e.id]?.titre || 'Annonce'} : fiche complète enregistrée`); else notice(`PAGE ${e.page}`, e.added ? `${e.added} nouvelle${e.added > 1 ? 's' : ''} annonce${e.added > 1 ? 's' : ''}` : `${e.read} annonces déjà connues, mises à jour`); }

$('copy').onclick = async () => { const b = $('copy'); try { await navigator.clipboard.writeText(aiText()); b.textContent = 'Copié, collez dans votre IA'; b.classList.add('ok'); } catch { b.textContent = 'Copie refusée, utilisez « Texte IA »'; } setTimeout(() => { b.textContent = "Copier pour l'IA"; b.classList.remove('ok'); }, 2500); };
document.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
  const x = b.dataset.x, body = x === 'md' ? aiText() : CarnetExport[x](scoped());
  const a = el('a'); a.href = URL.createObjectURL(new Blob([body], { type: { md: 'text/markdown', csv: 'text/csv', json: 'application/json' }[x] + ';charset=utf-8' }));
  a.download = `carnet-auto-${new Date().toISOString().slice(0, 10)}.${x}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});
$('scope').onchange = e => { scope = e.target.value; follow = scope !== '*'; limit = 30; render(); };
$('q').oninput = () => { limit = 30; renderList(); };
document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; limit = 30; document.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderList(); });
$('more').onclick = () => { limit += 30; renderList(); };
$('desc').onchange = () => { size(); store.set({ 'pref:desc': $('desc').checked }); };
$('question').onchange = () => { size(); store.set({ 'pref:question': $('question').value }); };
$('clear').onclick = () => $('dlg').showModal();
$('dlg').onclose = async () => { if ($('dlg').returnValue !== 'yes') return; scope = '*'; follow = true; $('dlg').returnValue = ''; const all = await store.get(null); await store.remove(Object.keys(all).filter(k => !k.startsWith('pref:'))); notice('VIDE', 'Le carnet est vide', false); };

let t;
store.onChanged.addListener(c => {
  if (Object.keys(c).every(k => k.startsWith('pref:'))) return;
  clearTimeout(t); const ev = c.event?.newValue, cur = c.current?.newValue;
  if (cur && follow) scope = cur;
  if (ev) pending = ev;
  t = setTimeout(async () => { await load(); render(); say(pending); pending = null; }, 120);
});
let pending = null;
load().then(all => { scope = all.current || '*'; $('question').value = all['pref:question'] || DEFAULT_Q; $('desc').checked = all['pref:desc'] !== false; render(); });
