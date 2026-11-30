# Configuration Supabase & Déploiement — AYIH MANAGEMENT

## 1. Variables d'environnement requises

Configurez les variables suivantes dans votre environnement de déploiement (AI Studio Secrets / Vercel / `.env.local`) :

- `SUPABASE_URL` : URL de votre projet Supabase
- `SUPABASE_ANON_KEY` : Clé publique anonyme Supabase (requise pour vérifier les connexions)
- `SUPABASE_SERVICE_ROLE_KEY` : Clé secrète Service Role Supabase (exclusivement côté serveur, ne jamais exposer au navigateur)
- `VITE_SUPABASE_URL` : URL Supabase côté client (optionnel)
- `VITE_SUPABASE_ANON_KEY` : Clé anonyme côté client (optionnel)
- `GEMINI_API_KEY` : Clé API Google Gemini côté serveur pour l'assistant IA transversal et l'analyse RH

## 2. Initialisation de la base de données Supabase

1. Ouvrez le **SQL Editor** dans votre projet Supabase.
2. Exécutez les migrations SQL dans l'ordre : `001_initial_schema.sql`, puis `002_platform_state.sql`. Cette dernière crée `platform_state`, la table privée où le serveur persiste et recharge les données de l'application ; exécutez-la aussi si le schéma initial a déjà été installé.
3. Vérifiez dans **Storage** que les buckets `ayih-private-documents` (privé) et `ayih-public-assets` (public) ont bien été créés.

## 3. Lancement local

```bash
npm install
npm run dev
```

L'application démarre sur le port `3000` (`http://localhost:3000`).

## 4. Persistance des comptes et des données

Les comptes sont créés dans **Supabase Auth** et dans `profiles`. Les autres données applicatives sont sauvegardées dans `platform_state` par le serveur, avec la clé `SUPABASE_SERVICE_ROLE_KEY`. Les empreintes des mots de passe ne sont pas incluses dans cet état ; l'authentification est vérifiée par Supabase Auth.

## 5. Déploiement en production

```bash
npm run build
npm run start
```
