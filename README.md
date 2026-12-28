# 🎮 Backlog Killer

**Petit outil pour découvrir aléatoirement une pépite de sa collection STEAM.**

Fini le syndrome de la page blanche devant votre bibliothèque de jeux ! Backlog Killer se connecte à votre compte Steam pour vous proposer un jeu au hasard parmi ceux que vous possédez, afin de vous aider à vider votre pile de jeux en attente.

---

## 🛠️ Stack Technique

* **Framework :** [Next.js](https://nextjs.org/) (App Router)
* **Langage :** TypeScript
* **Styling :** Tailwind CSS

---

## 🚀 Installation en local

### Prérequis
* Node.js (v22.13 ou supérieur)
* npm

### Étapes d'installation

1. **Cloner le dépôt**
   ```bash
   git clone https://github.com/cparfait/backlog-killer.git
   cd backlog-killer
   ```

2. **Installer les dépendances**
   ```bash
   npm install
   ```

3. **Lancer l'application**
   Démarrez le serveur en mode développement :
   ```bash
   npm run dev
   ```

### Accès à l'application
Ouvrez votre navigateur et allez sur : 🌐 **[http://localhost:3000](http://localhost:3000)**

Au premier lancement, l'application demande une [clé API Steam](https://steamcommunity.com/dev/apikey) et l'enregistre dans `.local-config.json` (jamais commité).

---

## ⚙️ Configuration (facultative)

En local, rien n'est à configurer. Pour un serveur, copiez `.env.example` vers `.env.local` :

| Variable | Rôle |
| --- | --- |
| `APP_BASE_URL` | Adresse exacte utilisée dans le navigateur, ex. `https://jeux.exemple.fr`. Toute requête adressée à un autre hôte est refusée (erreur 421). |
| `STEAM_API_KEY` | Clé API Steam. Obligatoire hors `localhost` : la page `/setup` y est désactivée. |
| `SESSION_SECRET` | Secret de chiffrement des sessions, 32 caractères minimum. Généré automatiquement s'il est absent. |
| `BACKLOG_DATA_DIR` | Dossier où écrire le cache et la configuration (racine du projet par défaut). |

---

## 🔒 Sécurité

* L'application n'écoute que sur `127.0.0.1`. Pour l'ouvrir au réseau : `npm start -- -H 0.0.0.0`, avec `APP_BASE_URL` défini.
* Derrière un reverse proxy, utilisez HTTPS et transmettez l'en-tête `Host` d'origine.
* Les quotas par utilisateur sont en mémoire : ils supposent une seule instance du serveur.

---

## 🧪 Vérifications

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

---

## 🌐 Services externes

* **Steam** : bibliothèque, succès, prix, fiches et trailers. Les trailers sont en HLS ; un navigateur qui ne le lit pas ouvre la page Steam du jeu.
* **OpenCritic** : son API exige désormais une clé. La note Metacritic fournie par Steam prend le relais.
* **HowLongToBeat** : le site bloque les accès automatisés. Les durées sont donc absentes et le filtre de durée est ignoré, avec un message.

---

## 🏗️ Structure du projet

* `app/` : Contient les routes, les pages et l'API de l'application (Next.js App Router).
* `lib/` : Contient la logique métier et les utilitaires.
* `public/` : Contient les ressources statiques (images, icônes).
* `proxy.ts` : Contrôle de l'hôte et Content-Security-Policy, exécutés avant chaque requête.
* `next.config.ts` : Fichier de configuration du framework Next.js.

---

## 📜 Licence

Ce projet est sous licence MIT.
