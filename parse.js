// Transforme les données du site en fiches propres.
const CarnetParse = (() => {
  const AD = /-(\d{6,})\.htm$/;
  const num = s => { const m = String(s ?? '').replace(/[.\s\u00a0](?=\d{3}\b)/g, '').match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : null; };
  const idOf = url => { try { return new URL(url, 'https://www.subito.it').pathname.match(AD)?.[1] || null; } catch { return null; } };
  const mask = t => String(t || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email masqué]')
    .replace(/(?<![\d.,])(?:(?:\+|00)39[\s.]?)?3\d{2}[\s.\/-]?\d{3}[\s.\/-]?\d{3,4}(?![\d])/g, '[tél. masqué]')
    .replace(/(?<![\d.,])(?:(?:\+|00)39[\s.]?)?0\d{1,3}[\s.\/-]?\d{5,8}(?!\d)/g, '[tél. masqué]')
    .replace(/\r/g, '').trim();
  const power = s => { const k = String(s || '').match(/([\d.,]+)\s*kW/i), c = String(s || '').match(/([\d.,]+)\s*CV/i); return [k ? num(k[1]) : null, c ? num(c[1]) : null]; };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

  function fromList(a) {
    const id = idOf(a.url);
    if (!id) return null;
    const F = Object.fromEntries(a.features.map(f => [f.uri, f]));
    const v = (k, i = 0) => F[k]?.values?.[i]?.value ?? null;
    const car = l => F['/car']?.values?.find(x => x.label === l)?.value ?? null;
    const [kw, cv] = power(v('/power'));
    const caracteristiques = {};
    for (const f of a.features) {
      if (f.uri === '/mileage') continue; // tranche ; la valeur exacte est dans mileage_scalar
      caracteristiques[f.label || f.uri] = f.values.map(x => x.value).filter(Boolean).join(' / ');
    }
    return clean({
      id, url: a.url, titre: a.subject, marque: car('Marca'), modele: car('Modello'), version: car('Versione'),
      prix_eur: num(F['/price']?.values?.[0]?.key), km: num(F['/mileage_scalar']?.values?.[0]?.key),
      annee: num(v('/year')), immatriculation: v('/register_date'), carburant: v('/fuel'), boite: v('/gearbox'),
      puissance_kw: kw, puissance_cv: cv, emissions: v('/pollution'), carrosserie: v('/car_type'), couleur: v('/color'),
      portes: v('/doors'), places: v('/seats'), etat: v('/vehicle_status'), neopatentati: v('/newdrivers_only'), tva_recuperable: v('/vat_deductible'),
      commune: a.geo?.town?.value, province: a.geo?.city?.value, region: a.geo?.region?.value,
      publiee_le: a.date, vendeur: a.pro ? 'Professionnel' : 'Particulier', enseigne: a.shop || null,
      nb_photos: a.images.length, photos: a.images, description: mask(a.body), caracteristiques
    });
  }

  function fromDetail(doc, href) {
    const id = idOf(href), main = doc.querySelector('main') || doc.body;
    if (!id || !main) return null;
    const txt = e => (e?.textContent || '').replace(/\s+/g, ' ').trim();
    const fiche = {}, equipements = [];
    main.querySelectorAll('dl dt').forEach(dt => {
      const dd = dt.parentElement.querySelector('dd') && dt.nextElementSibling?.tagName === 'DD' ? dt.nextElementSibling : null;
      if (dd && txt(dt)) fiche[txt(dt)] = txt(dd);
    });
    main.querySelectorAll('ul[class*="feature-list"] > li').forEach(li => {
      if (li.children.length === 2) fiche[txt(li.children[0])] = txt(li.children[1]);
      else if (txt(li)) equipements.push(txt(li));
    });
    if (!Object.keys(fiche).length) return null;
    let ld = null;
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { const j = JSON.parse(s.textContent); if (j['@type'] === 'Product' && idOf(j.offers?.url) === id) ld = j; } catch { /* bloc illisible */ }
    }
    const d = main.querySelector('p[class*="_description"]');
    const pw = power(fiche['Potenza']);
    // Images de la galerie : URL réellement chargée, lazy-loading et variantes srcset.
    const photoSet = new Set();
    const addPhoto = value => {
      if (!value || typeof value !== 'string') return;
      const raw = value.trim().split(/\\s+/)[0];
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;
      try {
        const u = new URL(raw, location.href);
        if (u.protocol !== 'https:') return;
        // Les photos d'annonces Subito sont servies par son CDN.
        if (/images\\.sbito\\.it$/i.test(u.hostname)) {
          u.hash = '';
          photoSet.add(u.href);
        }
      } catch { /* URL non exploitable */ }
    };
    for (const img of main.querySelectorAll('img')) {
      addPhoto(img.currentSrc);
      addPhoto(img.src);
      addPhoto(img.getAttribute('data-src'));
      addPhoto(img.getAttribute('data-original'));
      for (const candidate of (img.getAttribute('srcset') || '').split(',')) addPhoto(candidate.trim().split(/\\s+/)[0]);
    }
    for (const source of main.querySelectorAll('picture source[srcset]')) {
      for (const candidate of source.getAttribute('srcset').split(',')) addPhoto(candidate.trim().split(/\\s+/)[0]);
    }
    const ldImages = Array.isArray(ld?.image) ? ld.image : ld?.image ? [ld.image] : [];
    ldImages.forEach(addPhoto);
    const photos = [...photoSet];
    return {
      ad: clean({
        id, url: href.split(/[?#]/)[0], description: mask(d?.innerText || d?.textContent || ld?.description),
        fiche_technique: fiche, equipements, photos, nb_photos: photos.length, complete_le: new Date().toISOString()
      }),
      // Ces valeurs ne servent que si l'annonce n'a pas déjà été lue dans une liste.
      fallback: clean({
        titre: txt(doc.querySelector('h1')) || ld?.name, prix_eur: num(ld?.offers?.price), marque: fiche.Marca, modele: fiche.Modello, version: fiche.Versione,
        km: num(fiche.Chilometri), annee: num(String(fiche.Immatricolazione || '').match(/\d{4}/)?.[0]), immatriculation: fiche.Immatricolazione,
        carburant: fiche.Carburante, boite: fiche.Cambio, puissance_kw: pw[0], puissance_cv: pw[1], emissions: fiche['Classe Emissioni'],
        carrosserie: fiche.Carrozzeria, photos
      })
    };
  }
  return { idOf, mask, num, fromList, fromDetail };
})();
if (typeof module !== 'undefined') module.exports = CarnetParse;
