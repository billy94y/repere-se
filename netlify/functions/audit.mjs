import { analyse } from '../lib/analyse.mjs';
import { fetchPage, UserError } from '../lib/fetch-page.mjs';
import { accountState, recordUse } from '../lib/quota.mjs';
import { json } from '../lib/stripe.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non permise.' }, 405);
  try {
    const { url, key } = await req.json().catch(() => ({}));

    // Sans clé : essai gratuit (compté dans le navigateur). Avec clé : limite mensuelle du forfait.
    let account = null;
    if (key) {
      account = await accountState(key);
      if (!account) return json({ error: "Clé d'accès invalide.", code: 'invalid_key' }, 401);
      if (!account.plan) return json({ error: "Ton abonnement n'est plus actif.", code: 'inactive' }, 402);
      if (account.used >= account.limit) {
        return json({
          error: `Tu as utilisé tes ${account.limit} audits de ce mois. Choisis un forfait plus grand ou reviens le mois prochain.`,
          code: 'limit',
        }, 429);
      }
    }

    const page = await fetchPage(url);
    if (page.status >= 400) {
      throw new UserError(`Le site a répondu avec le code ${page.status}. Vérifie l'adresse; certains sites bloquent les outils d'analyse.`);
    }
    if (!/html/i.test(page.headers['content-type'] || '')) throw new UserError("Cette adresse n'est pas une page web.");

    const optional = (path) => fetchPage(new URL(path, page.url).href, 3000).catch(() => null);
    const [robots, sitemap] = await Promise.all([optional('/robots.txt'), optional('/sitemap.xml')]);
    const hasRobots = robots?.status === 200 && !/<html/i.test(robots.body);

    const result = analyse(page, {
      robots: hasRobots,
      sitemap: (sitemap?.status === 200 && /<(urlset|sitemapindex)/i.test(sitemap.body)) ||
        (hasRobots && /^\s*sitemap:/im.test(robots.body)),
    });

    if (account) {
      // Seuls les audits réussis comptent. Un échec du compteur ne doit pas perdre le rapport.
      await recordUse(account.customerId, account.used).catch((err) => console.error(err));
      result.usage = { plan: account.plan, used: account.used + 1, limit: account.limit };
    }
    return json(result);
  } catch (err) {
    if (err instanceof UserError) return json({ error: err.message }, 400);
    console.error(err);
    return json({ error: "Impossible de charger ce site. Vérifie l'adresse et réessaie." }, 502);
  }
};

export const config = {
  path: '/api/audit',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
