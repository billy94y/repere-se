// Analyse d'une page HTML : renvoie un score et une liste de vérifications.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç' };

const decode = (s) => s
  .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
    const code = parseInt(n, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  })
  .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);

const clean = (s) => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function tags(html, name) {
  return [...html.matchAll(new RegExp(`<${name}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi'))].map((m) => {
    const attrs = {};
    for (const a of m[1].matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    }
    return attrs;
  });
}

export function analyse({ url, status, headers, body, bytes, ms }, { robots, sitemap }) {
  const noComments = body.replace(/<!--[\s\S]*?-->/g, '');
  const jsonLd = /<script[^>]+application\/ld\+json/i.test(noComments);
  const html = noComments.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ');

  const metas = tags(html, 'meta');
  const meta = (key) => metas.find((m) => (m.name || m.property || '').toLowerCase() === key)?.content?.trim() || '';
  const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '');
  const description = meta('description');
  const h1 = [...html.matchAll(/<h1[\s>]/gi)].length;
  const h2 = [...html.matchAll(/<h2[\s>]/gi)].length;
  const images = tags(html, 'img');
  const noAlt = images.filter((i) => i.alt === undefined).length;
  const canonical = tags(html, 'link').find((l) => l.rel?.toLowerCase() === 'canonical')?.href || '';
  const lang = tags(html, 'html')[0]?.lang || '';
  const noindex = /noindex|\bnone\b/i.test(`${meta('robots')} ${meta('googlebot')} ${headers['x-robots-tag'] || ''}`);
  const bodyHtml = /<body[\s\S]*/i.exec(html)?.[0] || html;
  const words = clean(bodyHtml).split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const internal = tags(html, 'a').filter((a) => {
    if (!a.href || /^(#|mailto:|tel:|javascript:)/i.test(a.href)) return false;
    try { return new URL(a.href, url).hostname === url.hostname; } catch { return false; }
  }).length;

  const checks = [];
  const add = (group, label, state, detail, fix, weight) =>
    checks.push({ group, label, state, detail, fix: state === 'ok' ? '' : fix, weight });
  const range = (n, min, max) => (n === 0 ? 'fail' : n < min || n > max ? 'warn' : 'ok');

  add('Indexation', 'Page accessible', status === 200 ? 'ok' : 'fail', `Code HTTP ${status}.`,
    'Fais répondre cette adresse avec un code 200, ou redirige-la vers la bonne page.', 10);
  add('Indexation', 'Indexation permise', noindex ? 'fail' : 'ok',
    noindex ? 'La page demande aux moteurs de ne pas l’afficher (noindex).' : 'Aucune directive noindex.',
    'Retire la directive noindex si cette page doit apparaître dans Google.', 10);
  add('Indexation', 'Connexion sécurisée', url.protocol === 'https:' ? 'ok' : 'fail', `Protocole ${url.protocol.slice(0, -1)}.`,
    'Active un certificat SSL et redirige tout le trafic vers https.', 8);
  add('Indexation', 'Fichier robots.txt', robots ? 'ok' : 'warn', robots ? 'Trouvé.' : 'Introuvable.',
    'Ajoute un fichier robots.txt à la racine du site.', 2);
  add('Indexation', 'Plan du site', sitemap ? 'ok' : 'warn', sitemap ? 'Trouvé.' : 'Aucun sitemap détecté.',
    'Génère un sitemap.xml, déclare-le dans robots.txt et dans Google Search Console.', 3);
  add('Indexation', 'Adresse canonique', canonical ? 'ok' : 'warn', canonical || 'Absente.',
    'Ajoute <link rel="canonical" href="…"> avec l’adresse officielle de la page.', 4);

  add('Contenu', 'Titre de la page', range(title.length, 30, 60), title ? `${title.length} caractères.` : 'Aucun titre.',
    'Écris un titre unique de 30 à 60 caractères avec ton sujet principal au début.', 10);
  add('Contenu', 'Méta-description', range(description.length, 70, 160),
    description ? `${description.length} caractères.` : 'Aucune description.',
    'Rédige 70 à 160 caractères qui donnent envie de cliquer.', 8);
  add('Contenu', 'Titre principal (H1)', h1 === 1 ? 'ok' : h1 ? 'warn' : 'fail', `${h1} balise(s) H1.`,
    'Garde un seul H1 qui annonce clairement le sujet de la page.', 6);
  add('Contenu', 'Sous-titres (H2)', h2 ? 'ok' : 'warn', `${h2} balise(s) H2.`,
    'Découpe le texte avec des sous-titres H2 descriptifs.', 3);
  add('Contenu', 'Quantité de texte', words >= 300 ? 'ok' : 'warn', `Environ ${words} mots dans le HTML.`,
    'Si la page est mince, réponds aux questions de tes clients. Un contenu affiché par JavaScript n’est pas compté ici.', 5);
  add('Contenu', 'Texte des images', !noAlt ? 'ok' : noAlt === images.length ? 'fail' : 'warn',
    images.length ? `${noAlt} image(s) sur ${images.length} sans attribut alt.` : 'Aucune image.',
    'Décris chaque image utile avec un attribut alt (alt="" pour les images décoratives).', 5);
  add('Contenu', 'Liens internes', internal >= 3 ? 'ok' : 'warn', `${internal} lien(s) vers ton site.`,
    'Ajoute des liens vers tes autres pages importantes.', 3);

  add('Technique et partage', 'Affichage mobile', meta('viewport') ? 'ok' : 'fail',
    meta('viewport') ? 'Balise viewport présente.' : 'Balise viewport absente.',
    'Ajoute <meta name="viewport" content="width=device-width, initial-scale=1">.', 7);
  add('Technique et partage', 'Langue déclarée', lang ? 'ok' : 'warn', lang || 'Absente.',
    'Ajoute l’attribut lang, par exemple <html lang="fr-CA">.', 2);
  add('Technique et partage', 'Aperçu sur les réseaux', meta('og:title') && meta('og:image') ? 'ok' : 'warn',
    meta('og:title') && meta('og:image') ? 'og:title et og:image présents.' : 'Balises Open Graph incomplètes.',
    'Ajoute og:title, og:description et og:image (1200 × 630 px).', 3);
  add('Technique et partage', 'Données structurées', jsonLd ? 'ok' : 'warn', jsonLd ? 'JSON-LD détecté.' : 'Aucun JSON-LD détecté.',
    'Ajoute un balisage schema.org adapté (entreprise locale, produit, article).', 3);
  add('Technique et partage', 'Temps de réponse', ms < 1000 ? 'ok' : ms < 3000 ? 'warn' : 'fail', `${(ms / 1000).toFixed(1)} s pour le HTML.`,
    'Active la mise en cache ou un CDN, ou change d’hébergeur.', 5);
  add('Technique et partage', 'Poids du HTML', bytes < 500_000 ? 'ok' : 'warn', `${Math.round(bytes / 1000)} Ko.`,
    'Retire le code inutile intégré directement dans la page.', 2);

  const total = checks.reduce((sum, c) => sum + c.weight, 0);
  const points = checks.reduce((sum, c) => sum + c.weight * { ok: 1, warn: 0.5, fail: 0 }[c.state], 0);
  let score = Math.round((points / total) * 100);
  if (noindex || status !== 200) score = Math.min(score, 40);

  return { url: url.href, score, title, description, checks };
}
