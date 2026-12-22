// Forfaits : la clé correspond à la « clé de recherche » (lookup key) du prix dans Stripe.
export const PLANS = {
  essentiel: { name: 'Essentiel', limit: 30 },
  pro: { name: 'Pro', limit: 150 },
  agence: { name: 'Agence', limit: 600 },
};

/** Clé du compteur mensuel enregistré dans les métadonnées du client Stripe. */
export const monthKey = (date = new Date()) => `u_${date.toISOString().slice(0, 7).replace('-', '_')}`;
