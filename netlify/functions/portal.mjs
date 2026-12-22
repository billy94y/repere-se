// Portail client Stripe : annulation, carte, factures.
import { env, json, readKey, stripe } from '../lib/stripe.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non permise.' }, 405);
  try {
    const { key } = await req.json().catch(() => ({}));
    const customer = readKey(key);
    if (!customer) return json({ error: "Clé d'accès invalide." }, 401);
    const session = await stripe('billing_portal/sessions', { customer, return_url: env('SITE_URL') }, 'POST');
    return json({ url: session.url });
  } catch (err) {
    console.error(err);
    return json({ error: "La gestion de l'abonnement est indisponible pour le moment." }, 500);
  }
};

export const config = {
  path: '/api/portal',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
