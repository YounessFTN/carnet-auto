// Formats de sortie. `t` est la langue choisie (voir i18n.js).
const CarnetExport = (() => {
  const COLS = ['id','titre','marque','modele','version','prix_eur','ancien_prix_eur','km','annee','immatriculation','carburant','boite','puissance_kw','puissance_cv','emissions','carrosserie','couleur','portes','places','etat','neopatentati','tva_recuperable','commune','province','region','vendeur','enseigne','publiee_le','nb_photos','url'];
  const flat = o => Object.entries(o || {}).map(([k, v]) => `${k}: ${v}`).join(' ; ');
  const cell = v => { let s = v == null ? '' : String(v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const name = (t, k) => t.out.keys[k] || k;
  // Traduit les quelques valeurs écrites par l'extension ; les textes de l'annonce ne changent pas.
  function value(t, k, v) {
    if (k === 'description' && v) return Object.entries(t.out.masks).reduce((s, [from, to]) => s.replaceAll(from, to), String(v));
    return t.out.values[k]?.[v] ?? v;
  }
  function csv(ads, t) {
    const head = [...COLS, 'fiche_technique', 'equipements', 'description', 'photos'].map(c => name(t, c));
    const rows = ads.map(a => [...COLS.map(c => value(t, c, a[c])), flat(a.fiche_technique), (a.equipements || []).join(', '), value(t, 'description', a.description), (a.photos || []).join(' ')].map(cell).join(';'));
    return '\ufeff' + [head.join(';'), ...rows].join('\r\n');
  }
  const json = (ads, t) => JSON.stringify(ads.map(a => Object.fromEntries(Object.entries(a).map(([k, v]) => [name(t, k), value(t, k, v)]))), null, 2);
  const SKIP = new Set(['id', 'titre', 'nb_photos']);
  function block(a, t, desc) {
    const l = [a.titre || a.id, COLS.filter(c => !SKIP.has(c) && a[c] != null).map(c => `${name(t, c)}=${value(t, c, a[c])}`).join(' | ')];
    const known = new Set(COLS.map(c => String(a[c] ?? '').toLowerCase()));
    const extra = Object.fromEntries(Object.entries(a.fiche_technique || {}).filter(([, v]) => !known.has(String(v).toLowerCase())));
    if (Object.keys(extra).length) l.push(t.out.sheet + flat(extra));
    if (a.equipements?.length) l.push(t.out.equipment + a.equipements.join(', '));
    if (desc && a.description) l.push(t.out.description + value(t, 'description', a.description).replace(/\s*\n\s*/g, ' / '));
    return l.join('\n');
  }
  const head = (n, question, source, t) => `${question.trim()}\n\n${t.out.intro(source, n, new Date().toLocaleDateString(t.locale))}\n\n`;
  function ai(ads, { question, desc = true, source = '', t }) {
    const blocks = ads.map((a, i) => `### ${i + 1}. ${block(a, t, desc)}`);
    return `${head(ads.length, question, source, t)}${blocks.join('\n\n')}\n`;
  }
  // Longueur exacte de ai(), sans reconstruire les textes : celle de chaque annonce est gardée tant que l'annonce ne change pas.
  const lengths = new WeakMap();
  function aiLength(ads, { question, desc = true, source = '', t }) {
    let n = head(ads.length, question, source, t).length + 1 + 2 * Math.max(0, ads.length - 1);
    ads.forEach((a, i) => {
      let c = lengths.get(a);
      if (!c || c.t !== t || c.desc !== desc) lengths.set(a, c = { t, desc, n: block(a, t, desc).length });
      n += c.n + 6 + String(i + 1).length;
    });
    return n;
  }
  return { csv, json, ai, aiLength };
})();
if (typeof module !== 'undefined') module.exports = CarnetExport;
