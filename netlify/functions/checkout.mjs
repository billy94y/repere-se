import { PLANS } from '../lib/plans.mjs';
import { env, json, priceIdFor, stripe } from '../lib/stripe.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non permise.' }, 405);
  try {
    const { plan } = await req.json().catch(() => ({}));
    if (!PLANS[plan]) return json({ error: 'Choisis un forfait valide.' }, 400);
    const site = env('SITE_URL').replace(/\/$/, '');
    const session = await stripe('checkout/sessions', {
      mode: 'subscription',
      'line_items[0][price]': await priceIdFor(plan),
      'line_items[0][quantity]': '1',
      success_url: `${site}/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/#tarif`,
      allow_promotion_codes: 'true',
      locale: 'fr-CA',
    }, 'POST');
    return json({ url: session.url });
  } catch (err) {
    console.error(err);
    return json({ error: 'Le paiement est indisponible pour le moment. Réessaie dans quelques minutes.' }, 500);
  }
};

export const config = {
  path: '/api/checkout',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
