// Confirme un paiement (sessionId) ou revérifie une clé d'accès existante.
import { PLANS } from '../lib/plans.mjs';
import { accountState, usageFor } from '../lib/quota.mjs';
import { isPaying, json, signKey, stripe } from '../lib/stripe.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non permise.' }, 405);
  try {
    const { sessionId, key } = await req.json().catch(() => ({}));

    if (sessionId) {
      if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return json({ active: false }, 400);
      const session = await stripe(`checkout/sessions/${sessionId}`, { 'expand[]': 'subscription' });
      const sub = session.subscription;
      const plan = sub?.items.data.map((item) => item.price.lookup_key).find((k) => PLANS[k]);
      if (session.status !== 'complete' || !isPaying(sub?.status) || !plan) return json({ active: false });
      return json({
        active: true, key: signKey(session.customer), plan,
        limit: PLANS[plan].limit, used: await usageFor(session.customer),
      });
    }

    const account = await accountState(key);
    if (!account?.plan) return json({ active: false });
    return json({ active: true, key, plan: account.plan, limit: account.limit, used: account.used });
  } catch (err) {
    console.error(err);
    // 500 et non « inactif » : une panne ne doit pas effacer la clé d'un abonné.
    return json({ error: 'Impossible de vérifier ton abonnement pour le moment.' }, 500);
  }
};

export const config = {
  path: '/api/access',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
