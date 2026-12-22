// Limite mensuelle d'audits, comptée dans les métadonnées du client Stripe (aucune base de données).
import { PLANS, monthKey } from './plans.mjs';
import { activePlan, readKey, stripe } from './stripe.mjs';

export async function usageFor(customerId) {
  const customer = await stripe(`customers/${customerId}`);
  return Number(customer.metadata?.[monthKey()]) || 0;
}

export async function recordUse(customerId, used) {
  await stripe(`customers/${customerId}`, { [`metadata[${monthKey()}]`]: String(used + 1) }, 'POST');
}

/** null si la clé est invalide; plan null si l'abonnement n'est plus actif. */
export async function accountState(key) {
  const customerId = readKey(key);
  if (!customerId) return null;
  const plan = await activePlan(customerId);
  if (!plan) return { customerId, plan: null };
  return { customerId, plan, limit: PLANS[plan].limit, used: await usageFor(customerId) };
}
