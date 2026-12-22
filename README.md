# Repère SEO

Audit SEO d'une page, 3 audits gratuits, puis abonnement à 9 $/mois (Stripe Checkout).

## Fichiers

    public/index.html          interface, paywall et logique navigateur
    netlify/functions/         audit, checkout, access, portal
    netlify/lib/               analyse SEO, téléchargement protégé, Stripe
    netlify.toml               configuration Netlify
    .env.example               modèle des variables

## Parcours

Adresse → rapport (3 fois) → modale d'abonnement → Stripe Checkout → retour sur le site →
paiement vérifié côté serveur → clé d'accès enregistrée → audits selon le forfait (Essentiel 9 $ / 30 par mois, Pro 19 $ / 150, Agence 39 $ / 600 avec nom d'agence sur le PDF), export PDF, portail client.

## Variables d'environnement

| Nom | Valeur |
|---|---|
| STRIPE_SECRET_KEY | Clé secrète Stripe (sk_test_… puis sk_live_…) |
| ACCESS_TOKEN_SECRET | Chaîne aléatoire de 32 caractères ou plus. Ne la change pas : les clés des abonnés cesseraient de fonctionner. |
| SITE_URL | Adresse du site, ex. https://repere-seo.netlify.app |

Ne mets jamais la clé secrète dans index.html ni sur GitHub.

## Déploiement (Netlify)

1. Stripe, en mode test : crée 3 prix mensuels CAD (9, 19 et 39 $) avec les clés de recherche (lookup keys) exactes : essentiel, pro, agence.
2. Stripe : active le portail client, annulation et changement de forfait permis entre les 3 prix.
3. Stripe : copie la clé secrète de test.
4. GitHub : crée un dépôt et téléverses-y le contenu de ce dossier.
5. Netlify : « Add new project » > « Import an existing project » > choisis le dépôt. Aucune commande de build.
6. Netlify : ajoute les 3 variables dans les paramètres du projet, puis relance le déploiement.
7. Teste avec la carte 4242 4242 4242 4242, une date future et un CVC quelconque.
8. Vérifie : audit d'un vrai site, 4e audit bloqué, paiement, clé copiée puis collée dans un autre navigateur, annulation.
9. Pour encaisser : active ton compte Stripe, recrée les 3 prix (mêmes lookup keys) en mode réel, remplace STRIPE_SECRET_KEY, active le portail en mode réel, redéploie.

N'utilise pas le glisser-déposer du dossier public seul : les fonctions seraient absentes.

## Limites connues

- Le compteur gratuit et le bouton PDF sont contrôlés par le navigateur : vider les données, utiliser une
  fenêtre privée ou imprimer avec le menu du navigateur les contourne. Pour fermer ces accès : comptes et
  compteur côté serveur (ex. Supabase).
- La clé d'accès peut être partagée; elle ne fonctionne que si l'abonnement est actif. La perdre exige une aide
  manuelle (aucune récupération par courriel).
- Une seule page analysée à la fois; le contenu généré par JavaScript n'est pas vu.
- Le style Tailwind est précompilé dans index.html : une nouvelle classe Tailwind n'aura aucun effet sans recompilation.

## Avant d'encaisser

- Ajoute un courriel de contact, des conditions d'abonnement et une politique de confidentialité.
- Vérifie tes obligations de taxes (TPS/TVQ).
- Vérifie que le nom « Repère SEO » est libre.
