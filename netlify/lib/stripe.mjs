import { createHmac, timingSafeEqual } from 'node:crypto';
import { PLANS } from './plans.mjs';

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variable d'environnement manquante : ${name}`);
  return value;
}

/** Appel à l'API Stripe sans dépendance. */
export async function stripe(path, params, method = 'GET') {
  const query = params ? new URLSearchParams(params).toString() : '';
  const url = `https://api.stripe.com/v1/${path}${method === 'GET' && query ? `?${query}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`,
      ...(method === 'POST' && { 'content-type': 'application/x-www-form-urlencoded' }),
    },
    body: method === 'POST' ? query : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status} : ${data.error?.message}`);
  return data;
}

const hmac = (text) => {
  const secret = env('ACCESS_TOKEN_SECRET');
  if (secret.length < 32) throw new Error('ACCESS_TOKEN_SECRET doit contenir au moins 32 caractères');
  return createHmac('sha256', secret).update(text).digest('base64url');
};

/** Clé d'accès signée : identifiant client Stripe + signature. */
export const signKey = (customerId) => `${customerId}.${hmac(customerId)}`;

export function readKey(key) {
  const [customerId, signature] = String(key || '').split('.');
  if (!customerId?.startsWith('cus_') || !signature) return null;
  const a = Buffer.from(signature);
  const b = Buffer.from(hmac(customerId));
  return a.length === b.length && timingSafeEqual(a, b) ? customerId : null;
}

export const isPaying = (status) => status === 'active' || status === 'trialing';

/** Forfait payant le plus élevé du client, ou null s'il n'a aucun abonnement actif. */
export async function activePlan(customerId) {
  const list = await stripe('subscriptions', { customer: customerId, status: 'all', limit: '20' });
  const plans = list.data
    .filter((sub) => isPaying(sub.status))
    .flatMap((sub) => sub.items.data.map((item) => item.price.lookup_key))
    .filter((key) => PLANS[key]);
  return plans.sort((a, b) => PLANS[b].limit - PLANS[a].limit)[0] || null;
}

const priceCache = new Map();

/** Identifiant du prix Stripe d'un forfait, retrouvé par sa clé de recherche. */
export async function priceIdFor(plan) {
  if (!PLANS[plan]) throw new Error(`Forfait inconnu : ${plan}`);
  if (!priceCache.has(plan)) {
    const found = await stripe('prices', { 'lookup_keys[]': plan, active: 'true', limit: '1' });
    if (!found.data[0]) throw new Error(`Aucun prix Stripe avec la clé de recherche « ${plan} »`);
    priceCache.set(plan, found.data[0].id);
  }
  return priceCache.get(plan);
}
