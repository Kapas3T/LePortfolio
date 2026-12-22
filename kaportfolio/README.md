# kaportfolio

Le site de kapas : le code sous le nom Kapas3T, la musique et le graphisme sous le nom _CX.
Le projet dans son ensemble et la feuille de route sont dans le [README racine](../README.md).

Stack : Next.js 16 (App Router, Turbopack, Cache Components), React 19, Tailwind CSS 4, [motion](https://motion.dev) pour les animations liées au défilement, [Lenis](https://lenis.darkroom.engineering) pour le défilement fluide.

## Commandes

Toutes depuis ce dossier (`kaportfolio/`) :

| Commande | Effet |
|---|---|
| `npm install` | Installe les dépendances |
| `npm run dev` | Lance le site en local sur http://localhost:3000 |
| `npm run lint` | Vérifie le code avec ESLint |
| `npx tsc --noEmit` | Vérifie les types |
| `npm test` | Lance les tests (Vitest). La base de développement doit tourner : `docker compose -f ../compose.dev.yaml up -d db` |
| `npm run build` | Construit la version de production |
| `npm start` | Sert la version construite |

Avant de pousser : `npm run lint`, `npx tsc --noEmit` et `npm run build` doivent passer.

Les variables d'environnement de la page `/cx` sont listées dans `.env.example` (copier en `.env.local` pour développer). Les tests lisent `.env.test`. Une seule est facultative : `GITHUB_TOKEN`, qui fait passer la limite de l'API GitHub de 60 à 5 000 appels par heure ; sans elle, la page `/code` fonctionne aussi, puisque ses données sont gardées une heure en cache.

Le site a besoin de `ffmpeg` et `ffprobe` pour préparer les sons. Dans Docker ils sont installés ; en local, il faut les avoir dans le `PATH`.

## Les pages

| Adresse | Fichier | Contenu |
|---|---|---|
| `/` | `app/page.tsx` | Le hero, le manifeste, le passage de Kapas3T (jour) à _CX (nuit), les projets choisis, le contact |
| `/code` | `app/code/page.tsx` | Le côté code : tableau de bord GitHub en direct (chiffres, calendrier des contributions, projets récents, heures de commit, langages, derniers commits) |
| `/cx` | `app/cx/page.tsx` | Le côté son : la liste des sons publiés et le lecteur |
| `/cx/[slug]` | `app/cx/[slug]/page.tsx` | Un son, avec son lien à partager et son aperçu de lien |
| `/admin` | `app/admin/page.tsx` | L'admin : brouillons, publication, versions, suppression (réservé au compte `ADMIN_DISCORD_ID`) |
| `/admin/login` | `app/admin/login/page.tsx` | La connexion avec Discord |
| toute autre adresse | `app/not-found.tsx` | La page 404 |

## Où est quoi

```text
app/
  layout.tsx            police, métadonnées (titre, aperçus de lien), nav et défilement fluide
  page.tsx              l'accueil
  code/page.tsx         la page Kapas3T
  cx/                   la page _CX, la page d'un son et leurs images d'aperçu
  admin/                l'admin, la connexion et les actions
  api/cx/               les adresses signées du son : flux HLS, clé, fichier, FLAC, comptage des écoutes
  api/internal/         l'API interne du bot, protégée par `INTERNAL_API_TOKEN` et refusée si la requête vient de Cloudflare
  api/admin/            les envois depuis l'admin
  api/auth/discord/     la connexion OAuth2 avec Discord
  not-found.tsx         la page 404
  globals.css           couleurs, typographie et toutes les animations CSS
  opengraph-image.png   image d'aperçu de lien (et code/opengraph-image.png pour /code)
components/
  Nav.tsx               barre du haut et menu plein écran sur téléphone
  Hero.tsx              le nom « kapas » qui monte, réagit à la souris et se range dans la nav
  Manifesto.tsx         la phrase qui s'allume mot par mot
  TwoWorlds.tsx         Kapas3T le jour, _CX la nuit, et la vague entre les deux
  WorkList.tsx          « Selected work » et l'aperçu qui suit la souris
  Contact.tsx           e-mail, réseaux et ©
  PageTransition.tsx    les transitions entre les pages
  SmoothScroll.tsx      Lenis (défilement fluide)
  InView.tsx            lance une animation d'entrée quand un bloc arrive à l'écran
  TimeAgo.tsx           « il y a 3 jours », calculé dans le navigateur
  code/                 les graphiques de la page /code
  player/               le lecteur : barre fixe, vitesse, avance dans le son, contrôles du système, comptage
  cx/                   les composants _CX : liste des sons, console, jauge, code, téléchargement
  admin/                les formulaires et la liste de l'admin
instrumentation.ts      au démarrage du serveur : migrations, puis reprise des sons en cours de traitement
lib/
  cx/                   les sons : requêtes, signatures d'adresses, limite d'essais, ffmpeg, forme d'onde, traitement et file, stockage
  auth/                 la connexion Discord et les sessions de l'admin
  db/                   le schéma Drizzle et les migrations (dossier `drizzle/`)
  server/               les variables d'environnement, les réponses HTTP, l'API interne et l'accès admin
  github.ts             tout ce que la page /code lit sur GitHub
  calendar.ts           l'année en cours et l'année d'études
public/work/            les aperçus des projets choisis
design/og/              les modèles des images d'aperçu de lien
```

## Changer le contenu

**Les projets choisis.** Ils sont dans le tableau `WORK` de `components/WorkList.tsx` : titre, type, année, lien vers le dépôt et image d'aperçu. Sans `href`, la ligne n'est pas un lien (c'est le cas de « This website », dont le dépôt est privé). L'aperçu est un JPEG de 704 × 480 px dans `public/work/`, tiré d'une capture du projet.

**Les sons.** Deux façons de gérer les sons de `/cx` :
- *Le bot Discord* : poster un son dans le salon surveillé. Il devient un brouillon avec une carte dont les boutons publient, changent les infos, le mode de téléchargement ou le code, et suppriment. Tout est expliqué dans [`../bot/README.md`](../bot/README.md).
- *L'admin* (`/admin`, après connexion avec Discord) : envoyer un son, le publier ou le repasser en brouillon, remplacer une version, changer les infos, supprimer.

Rien n'est public tant que le son n'est pas publié.

**Les textes.**
- Le manifeste est dans `app/page.tsx`. Les mots entre `[crochets]` s'affichent en bleu.
- La phrase sous le hero est dans `components/Hero.tsx`.
- Les textes « The code stuff » et « The sound stuff » sont dans `components/TwoWorlds.tsx`.

**L'année d'études.** `lib/calendar.ts` compte les années à partir de la première, qui se termine le 10 août 2027 : la page dit « First-year », puis « Second-year » à partir du 11 août 2027, et ainsi de suite. Les pages se recalculent une fois par jour, donc le changement arrive au plus un jour en retard. Le © suit la même horloge.

**E-mail et réseaux.** En haut de `components/Contact.tsx`. Le domaine kapas3t.com et le routage des mails sont chez Cloudflare.

**Les liens de la nav.** Le tableau `links` de `components/Nav.tsx`. Un lien qui commence par `#` mène à une section de l'accueil, un lien qui commence par `/` mène à une page.

**Les images de partage.** Ce sont des PNG fixes de 1200 × 630 px, rendus à partir des modèles de `design/og/` avec la police du site. Pour en changer une : modifier le modèle, l'ouvrir dans Chrome, régler l'affichage à 1200 × 630 (outils de développement, mode appareil), faire une capture et remplacer `app/opengraph-image.png` (ou `app/code/opengraph-image.png`). Le texte alternatif est dans le fichier `.alt.txt` voisin. Les aperçus utilisent l'adresse https://kapas3t.com : ils ne marchent qu'une fois le site en ligne à cette adresse.

## Les règles du design

- **Couleurs.** Elles sont définies une fois, en haut de `app/globals.css` : `alu` (fond clair), `ink` (texte), `night` (fond sombre), `paper` (texte sur la nuit), et un seul accent, le bleu `signal` (`signal-night` sur fond sombre, un peu plus clair pour garder le contraste).
- **Typographie.** Une seule famille, Archivo, qu'on fait varier en largeur (de 62, serrée, à 125, large) avec les classes `wdth-*`, par exemple `wdth-112`.
- **Jour et nuit.** Le côté code est clair, le côté son est sombre. Chaque section pleine largeur porte `data-surface="day"` ou `data-surface="night"` : la nav lit cet attribut pour prendre la bonne couleur. Une nouvelle section doit le porter aussi.
- **Le mouvement.** Les animations ne font bouger que `transform` et `opacity`, que le navigateur anime sans redessiner la page : pas de dessin image par image dans un canvas plein écran, ni de grandes zones repeintes à chaque image (le premier hero, dessiné ainsi, saccadait). Chaque animation a son équivalent sans mouvement pour qui a activé « réduire les animations » : c'est le bloc `prefers-reduced-motion` à la fin de `app/globals.css`.

## La nav

Elle prend la couleur de la surface qui passe sous elle. Derrière les liens, un voile de cette couleur (`.nav-scrim`) empêche le contenu de se mélanger au texte quand on défile. Sur l'accueil, ce voile reste caché tant que le grand « kapas » du hero vole vers sa place dans la nav.

Sur téléphone, les liens sont dans un menu plein écran (une `<dialog>`). Il bloque le défilement, garde le focus à l'intérieur, se ferme avec Échap ou « Close », et rend le focus au bouton « Menu ».

## Les transitions entre les pages

Chaque page est entourée de `<PageTransition>` (`components/PageTransition.tsx`), qui utilise le composant `<ViewTransition>` de React. Les liens disent dans quel sens on va avec `transitionTypes` :

- `nav-forward` pour aller vers `/code` ou `/cx` : la page glisse vers la gauche ;
- `nav-back` pour revenir à l'accueil : la page glisse vers la droite.

Le CSS de ces animations est à la fin de `app/globals.css`. La nav ne bouge pas pendant la transition. Les boutons Précédent et Suivant du navigateur changent de page sans animation : c'est le comportement prévu de React et Next.js.

Pour une nouvelle page : entourer son `<main>` de `<PageTransition>`, et ajouter `transitionTypes={["nav-forward"]}` (ou `nav-back`) aux liens qui y mènent ou en partent. Pour la nav, c'est la fonction `direction` de `components/Nav.tsx` qui choisit.

## Les données GitHub

`lib/github.ts` fait trois appels à l'API publique de GitHub (le profil, les dépôts, les commits) et lit le calendrier public des contributions sur github.com. Le tout est gardé une heure en cache ; si GitHub ne répond pas, seulement quelques minutes, pour réessayer vite.

- Seuls les dépôts publics et personnels comptent : pas les forks, ni le dépôt du README de profil.
- Les descriptions viennent telles quelles de GitHub : une faute se corrige sur GitHub.
- Le calendrier est lu dans le code HTML de github.com. Si GitHub change sa page, il disparaît simplement de `/code` jusqu'à ce que `getDays()` soit adapté.

## Mettre en ligne

Le site tourne sur le homelab, avec `compose.yaml` (à la racine du dépôt) : `db` (Postgres 18), `web` (ce site, avec ffmpeg), `bot` (le bot Discord) et `cloudflared` (le tunnel). Aucun port n'est publié : on entre uniquement par le tunnel.

**1. Les applications Discord.** Dans le [portail développeur](https://discord.com/developers/applications), une application « prod » avec : le jeton du bot (Message Content Intent activé), l'identifiant client et le secret client, et l'adresse de retour OAuth2 `https://kapas3t.com/api/auth/discord/callback`. Une application « dev » sert en local, avec `http://localhost:3000/api/auth/discord/callback`, pour ne jamais lancer deux bots sur le même jeton.

Invitations (permissions : voir le salon, envoyer des messages, intégrer des liens, joindre des fichiers, lire l'historique) :
- dev : https://discord.com/oauth2/authorize?client_id=1584282979994181675&scope=bot&permissions=117760
- prod : https://discord.com/oauth2/authorize?client_id=1584286775516332167&scope=bot&permissions=117760

**2. Ton identifiant Discord** (`ADMIN_DISCORD_ID`). Dans Discord : Paramètres, Avancés, activer le mode développeur. Puis clic droit sur ton nom, « Copier l'identifiant de l'utilisateur ». Pour `CX_CHANNEL_ID`, même chose avec un clic droit sur le salon.

**3. Le tunnel Cloudflare.** Dans Cloudflare Zero Trust, Networks, Tunnels : créer un tunnel, copier son jeton dans `TUNNEL_TOKEN`, et ajouter un nom d'hôte public `kapas3t.com` vers le service `http://web:3000`. Les enregistrements MX du routage des mails ne changent pas.

Toujours chez Cloudflare, sur la zone kapas3t.com : **désactiver « Email Address Obfuscation »** (Security, Settings, ou l'ancien menu Scrape Shield ; ou une Configuration Rule qui la coupe pour tout le site). Elle est activée par défaut sur un domaine passé par le proxy : elle réécrit le lien `mailto:contact@kapas3t.com` du bas de chaque page en `/cdn-cgi/l/email-protection…`, et le HTML reçu ne correspond plus à celui de React, ce qui casse l'hydratation de toute page qui a ce lien.

**4. Le fichier `.env`.** Sur le homelab, à la racine du dépôt :

```sh
git clone https://github.com/Kapas3T/LePortfolio.git && cd LePortfolio
cp .env.example .env   # puis le remplir
```

| Variable | Rôle |
|---|---|
| `POSTGRES_PASSWORD` | Mot de passe de la base (`DATABASE_URL` est construite à partir de lui). Le générer avec `openssl rand -hex 32` : un caractère spécial casserait l'adresse |
| `PUBLIC_URL` | `https://kapas3t.com` |
| `MEDIA_SIGNING_SECRET` | Secret des adresses signées, 32 caractères ou plus : `openssl rand -hex 32` |
| `INTERNAL_API_TOKEN` | Secret partagé par le site et le bot : `openssl rand -hex 32` |
| `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | L'application Discord « prod » |
| `ADMIN_DISCORD_ID` | Ton identifiant Discord numérique : seul compte admin, et seul compte écouté par le bot |
| `CX_CHANNEL_ID` | Le salon surveillé par le bot |
| `TUNNEL_TOKEN` | Le jeton du tunnel |
| `GITHUB_TOKEN` | Facultatif, pour la page `/code` |

`DATABASE_URL`, `MEDIA_DIR` (`/data/media`) et `SITE_INTERNAL_URL` (`http://web:3000`) sont fixés par `compose.yaml`. Le `.env` n'est jamais commité.

Chaque service ne reçoit que ses variables (la liste `environment:` de chaque service dans `compose.yaml`, qui les prend dans `.env`) : le site, exposé à Internet, n'a ni le jeton du bot ni celui du tunnel, et le bot n'a ni le secret OAuth ni celui des adresses signées. Une nouvelle variable s'ajoute donc dans `.env` **et** dans le service qui en a besoin.

**5. Démarrer.**

```sh
docker compose up -d --build
docker compose logs -f web bot   # migrations appliquées, puis « Ready as … »
```

Les migrations de la base se lancent toutes seules au démarrage du site.

**Après la mise en ligne.** Ouvrir https://kapas3t.com, `/cx` et `/code` avec la console du navigateur ouverte : aucune erreur d'hydratation (« Hydration failed », « didn't match ») ne doit s'y trouver. S'il y en a une, vérifier d'abord que l'Email Address Obfuscation de Cloudflare est bien coupée (étape 3), puis vider le cache de Cloudflare.

**Sauvegardes.** Deux choses à sauvegarder : la base et le volume `media` (les sons, les versions HLS et les pochettes). Les volumes de `compose.yaml` s'appellent `kapas_pgdata` et `kapas_media` (visibles avec `docker volume ls`).

```sh
docker compose exec -T db pg_dump -U kapas --clean --if-exists kapas > backup.sql
docker run --rm -v kapas_media:/media -v "$PWD":/backup debian:bookworm-slim tar czf /backup/media.tar.gz -C /media .
```

Le `-T` est nécessaire : sans lui, un terminal peut transformer les fins de ligne et abîmer la sauvegarde.

**Restaurer.** Arrêter le site et le bot pour qu'ils n'écrivent rien pendant ce temps :

```sh
docker compose stop web bot
docker compose exec -T db psql -U kapas kapas < backup.sql
# le volume media, rendu à l'utilisateur `node` (uid 1000) pour que le site puisse y écrire
docker run --rm -v kapas_media:/media -v "$PWD":/backup debian:bookworm-slim \
  sh -c 'tar xzf /backup/media.tar.gz -C /media && chown -R 1000:1000 /media'
docker compose up -d
```

Le `--clean --if-exists` de la sauvegarde fait supprimer puis recréer les tables à la restauration. Sur une machine neuve, on part d'une base vide : `docker compose up -d db`, restaurer, puis `docker compose up -d`. Pour repartir d'une base vide sur une machine qui a déjà servi : `docker compose down`, `docker volume rm kapas_pgdata`, `docker compose up -d db`, puis restaurer.

**Mises à jour.**

```sh
git pull && docker compose up -d --build
```

**En développement.** `docker compose -f compose.dev.yaml up -d db` lance la base seule, puis `npm run dev` ici. Le dossier `media` local est ignoré par git. Le bot se lance depuis `bot/` avec l'application Discord « dev » (voir [`../bot/README.md`](../bot/README.md)).

## AGENTS.md

Ce fichier est écrit par `next dev` : ce sont les consignes de Next.js pour les assistants de code. Il faut le garder et le committer tel quel.
