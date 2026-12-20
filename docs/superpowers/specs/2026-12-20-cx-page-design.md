# Page _CX, bot Discord et admin : design

Date : 20 décembre 2026. État : proposé, en attente de ta validation.

## Pourquoi

Faire écouter ta musique, et surtout tes inédits, aux visiteurs et aux fans, sur ton propre site. Pouvoir partager un son par un lien (une prod à un artiste, un son à un ami) au lieu d'envoyer le fichier. Et que publier soit aussi simple que poster le fichier dans un salon de ton Discord.

## Objectifs

- Une page `/cx` « console » : le dernier inédit publié en grand vumètre, puis la liste de tous les sons.
- Un lecteur sur mesure, qui continue de jouer d'une page à l'autre, avec un changement de vitesse (super slowed, slowed, normal, sped up).
- Un lien public par son, avec un aperçu propre quand on le colle dans Discord, WhatsApp ou iMessage.
- Trois modes par son : non téléchargeable, téléchargeable par code, ouvert.
- Un bot Discord : tu postes le son, il répond avec une carte et des boutons, et rien n'est public sans ton clic.
- Une admin protégée par une connexion Discord limitée à ton compte, pour tout gérer depuis le site.
- Hébergement sur ton homelab : base de données, site, bot et cloudflared en conteneurs Docker.

## Non-objectifs (pas maintenant)

- La partie graphisme de _CX.
- L'effet de réverbération (« slowed + reverb »).
- Les commentaires, likes, playlists et albums.
- La synchronisation automatique avec les API de Spotify ou SoundCloud : tu ajoutes les liens toi-même.
- Plusieurs administrateurs, ou l'envoi de sons par quelqu'un d'autre que toi.
- Une vraie protection anti-copie (DRM) : on complique le téléchargement, on ne le rend pas impossible.

## Anti-objectifs (ce qui serait un échec même si ça marche)

- Une page qui saccade : le mouvement ne touche que `transform` et `opacity`, comme sur le reste du site.
- Un son en mode « non téléchargeable » qu'on récupère d'un clic droit ou avec une seule adresse de fichier.
- Un fichier envoyé qui se perd en route, ou un son publié sans ton accord.
- L'API interne du site (celle du bot) accessible depuis Internet.

## Contraintes

- Next.js 16 avec Cache Components (`kaportfolio/`). Les conventions de cette version diffèrent des habitudes : lire les guides dans `kaportfolio/node_modules/next/dist/docs/` avant d'écrire du code (`AGENTS.md`).
- Les règles du design du site (`kaportfolio/README.md`) : couleurs, Archivo et son axe de largeur, surfaces jour et nuit avec `data-surface`, mouvement en `transform` et `opacity` seulement, une variante sans mouvement pour chaque animation.
- Cloudflare limite le corps d'une requête à 100 Mo sur le plan gratuit : un envoi depuis l'admin, à travers le tunnel, ne peut pas dépasser 100 Mo. Les envois du bot passent par le réseau Docker et n'ont pas cette limite.
- Les conditions de Cloudflare l'autorisent à limiter un site gratuit qui sert surtout de l'audio. Au trafic d'un portfolio, le risque est faible ; Cloudflare R2 serait la solution si ça arrivait.
- Tu as Discord Nitro : la taille des fichiers postés n'est pas un souci.
- L'image Docker du site se construit sans base de données : aucune page qui lit la base ne doit être pré-rendue pendant `next build`. Ces pages se rendent à la requête, et leurs données sont mises en cache avec une étiquette.
- Les images d'aperçu générées (`next/og`) ne lisent ni le WOFF2 ni les axes variables : il faut une version statique d'Archivo (large, extra-gras) en TTF, tirée de la police variable (licence OFL).
- Les actions serveur de Next.js limitent la taille de ce qu'on leur envoie : l'envoi d'un fichier depuis l'admin passe par une route (`/api/admin/tracks`), lue en flux, qui vérifie la session.

## Ce que tu as décidé

- Hébergement sur le homelab, en conteneurs Docker sur un même réseau : la base, le serveur Node.js, le bot Discord et cloudflared.
- Le bot récupère le son posté dans un salon de ton serveur (tu y es seul) et l'envoie au site. Il répond avec une carte et des boutons ; rien n'est public sans ton clic.
- Les fichiers audio sur disque, la base ne garde que les infos. Seul le site écrit les données ; le bot passe par une API interne.
- L'admin : une ligne discrète dans le footer, « Admin? - Log in here. », une page de connexion, et la gestion complète des sons. Connexion avec Discord, limitée à ton compte.
- Tu ajoutes toi-même les fichiers de tes sorties Spotify et SoundCloud : tout se joue depuis nos propres fichiers.
- Les inédits sont publics, avec un lien par son.
- Les trois modes, réglés son par son : « non téléchargeable » (téléchargement caché et compliqué au maximum, qualité réduite), « par code » (bouton, code à 4 chiffres, puis la meilleure qualité disponible), « ouvert » (bouton, meilleure qualité, et écoute en qualité max).
- La page _CX en direction « console » : le dernier inédit en grand vumètre avec le lecteur, puis la liste. Pas de pochette obligatoire.
- BPM et tonalité donnés par toi, jamais devinés.
- Un changement de vitesse dans le lecteur : super slowed, slowed, sped up.
- Ce qui compte le plus : UX et motion design soignés, interactions satisfaisantes.

## Approches considérées

### Rendre l'écoute « non téléchargeable » difficile à télécharger

1. **Retenue : HLS chiffré.** Le son est découpé en morceaux de 6 secondes, chiffrés (AES-128), en qualité réduite. La liste des morceaux et la clé sont servies par des adresses signées qui expirent. Il n'existe aucun fichier complet à récupérer, et les outils simples ne trouvent rien. C'est le format des grands sites d'écoute, lu nativement par Safari et par hls.js ailleurs.
2. Un seul MP3 en qualité réduite derrière une adresse signée : simple, mais n'importe qui le récupère depuis l'onglet Réseau du navigateur.
3. Des morceaux chiffrés maison, déchiffrés en JavaScript : plus de code, une crypto faite maison et un comportement fragile sur Safari, pour une protection à peine meilleure que la 1.

### Où transformer les fichiers audio

1. **Retenue : dans le serveur du site**, avec une file d'attente enregistrée en base : un son à la fois, ffmpeg lancé en processus séparé, et reprise des traitements inachevés au démarrage du serveur. Pas de conteneur en plus.
2. Un conteneur « worker » séparé : plus propre si les traitements devenaient lourds, mais un service de plus à configurer pour un site à un seul auteur.
3. Dans le bot : contredit la règle « seul le site écrit les données ».

### La connexion à l'admin

1. **Retenue : la connexion Discord codée dans le site** (OAuth2 de Discord, sessions en base). Une cinquantaine de lignes, aucune dépendance.
2. La bibliothèque Auth.js : plus de code qu'on ne maîtrise pas et des risques de compatibilité avec Next.js 16, pour un seul compte autorisé.
3. Cloudflare Access devant `/admin` : très sûr, mais c'est la page de Cloudflare qui s'affiche, pas la tienne. Possible plus tard en protection supplémentaire.

### La base de données

PostgreSQL, dans le conteneur que tu avais prévu, avec Drizzle ORM pour le schéma et les migrations. SQLite serait plus simple, mais tu as choisi un conteneur de base, et deux services (site et migrations) y accèdent.

## La conception

### Vue d'ensemble

```text
                 Internet
                    │
            Cloudflare (kapas3t.com)
                    │ tunnel
 ┌──────────────────┼──────────────────────── homelab, réseau Docker « cx » ─┐
 │            ┌─────┴──────┐                                                  │
 │            │ cloudflared │                                                 │
 │            └─────┬──────┘                                                  │
 │                  │ http://web:3000                                         │
 │  ┌────────┐  ┌───┴─────────────┐  API interne  ┌────────┐   Discord       │
 │  │   db   ├──┤ web (Next.js +  │◄──────────────┤  bot   ├──── (Internet)   │
 │  │Postgres│  │ ffmpeg)         │               └────────┘                 │
 │  └────────┘  └───┬─────────────┘                                          │
 │                  │ volume « media » : fichiers audio                       │
 └──────────────────────────────────────────────────────────────────────────┘
```

Aucun conteneur ne publie de port vers l'extérieur. Le site n'est joignable que par le tunnel ; la base et l'API interne, seulement depuis le réseau Docker.

### Les données

Table `tracks` :

| Champ | Rôle |
|---|---|
| `id` | identifiant (uuid) |
| `slug` | l'adresse du son (`/cx/late-night-prod`). Suit le titre tant que le son n'a jamais été publié, puis ne change plus, pour ne jamais casser un lien déjà envoyé. |
| `title`, `bpm`, `key` | les infos ; `bpm` et `key` peuvent être vides |
| `spotifyUrl`, `soundcloudUrl` | liens de sortie. Un son qui a au moins un de ces liens est une « sortie », sinon un « inédit ». |
| `status` | `draft` ou `published` |
| `downloadMode` | `stream_only`, `code` ou `open` |
| `downloadCode` | 4 chiffres, créé au premier passage en mode code, modifiable dans l'admin |
| `version` | augmente à chaque nouvelle version du fichier |
| `processing` | `pending`, `processing`, `ready` ou `failed`, avec le message d'erreur |
| `durationMs`, `peaks` | durée, et la forme d'onde (environ 1 000 valeurs entre 0 et 1) |
| `original` | nom, format, taille et type du fichier envoyé |
| `hasCover` | une image a été jointe |
| `discordChannelId`, `discordMessageId` | la carte Discord de ce son |
| `plays`, `downloads` | compteurs |
| `createdAt`, `updatedAt`, `publishedAt` | dates |

Table `sessions` : le hash SHA-256 du jeton de session, l'identifiant Discord, la date de création et la date d'expiration.

### Les fichiers et leur traitement

Sur le volume `media`, un dossier par son et par version : `tracks/<id>/v<version>/`.

1. Le fichier envoyé est écrit en flux sur le disque (`original.<ext>`), jamais chargé en mémoire en entier.
2. `ffprobe` lit la durée et le format. Un fichier qui n'est pas de l'audio est refusé.
3. La forme d'onde : ffmpeg décode le son en mono à basse fréquence, le site garde le maximum de chaque tranche, environ 1 000 valeurs normalisées, enregistrées en base.
4. L'écoute protégée : HLS en AAC 128 kb/s, morceaux de 6 s chiffrés en AES-128, avec une clé aléatoire par version. La clé est gardée hors de toute adresse publique.
5. L'écoute en qualité max (mode ouvert) : le fichier d'origine s'il est déjà compressé (MP3, AAC, Ogg, Opus) ou en FLAC. Un WAV ou un AIFF est converti en FLAC : même qualité, environ moitié moins lourd.
6. Le son passe à `ready`, et le cache de la page _CX est rafraîchi.

Un seul traitement à la fois. Au démarrage du serveur (`instrumentation.ts`, fonction `register`), les sons restés en `pending` ou `processing` sont relancés. À vérifier pendant la construction : cette reprise ne doit tourner que dans le serveur lancé, jamais pendant `next build`. Supprimer un son supprime ses fichiers ; une nouvelle version remplace les fichiers de l'ancienne une fois traitée.

### Écouter et télécharger

Toutes les adresses de fichiers passent par le site, jamais par `public/` :

| Adresse | Quand | Ce qu'elle fait |
|---|---|---|
| `/api/cx/[id]/stream.m3u8` | non téléchargeable, par code | la liste des morceaux HLS, avec des adresses signées (HMAC) qui expirent |
| `/api/cx/[id]/seg/[n]` | idem | un morceau chiffré, si la signature est valide |
| `/api/cx/[id]/key` | idem | la clé, si la signature est valide (expiration courte), jamais mise en cache |
| `/api/cx/[id]/hq` | ouvert | le fichier qualité max, avec prise en charge des requêtes partielles (`Range`) pour avancer dans le son |
| `/api/cx/[id]/download` (POST) | par code, ouvert | vérifie le code s'il y en a un, puis renvoie une adresse de téléchargement signée, valable une minute |
| `/api/cx/[id]/file` | idem | le fichier d'origine en pièce jointe : « Titre (kapas).ext » |

Le code : 5 essais par visiteur et par son, puis 15 minutes d'attente (en mémoire du serveur ; l'adresse du visiteur vient de l'en-tête `cf-connecting-ip`). Un téléchargement réussi augmente le compteur.

Les trois modes s'appliquent aux sorties comme aux inédits.

Les adresses signées sont créées au moment où le lecteur les demande, jamais écrites dans le HTML mis en cache. Les morceaux restent valables 6 heures et la clé 10 minutes. Si une adresse a expiré (une pause très longue), le lecteur redemande la liste et reprend au même endroit.

### La page _CX

- `/cx` et `/cx/[slug]` : la même page, avec en grand le dernier inédit publié, ou le son du lien. Un son inconnu ou en brouillon donne la 404. Un brouillon s'écoute depuis l'admin, avec le même lecteur ; la page publique ne lit jamais la session, pour rester en cache.
- Surface de nuit, entourée de `<PageTransition>`. Le lien « Sound » de la nav et les liens « _CX » de l'accueil mènent à `/cx`, avec la transition « en avant ».
- **Le vumètre** : environ 64 barres sur ordinateur et 32 sur téléphone, calculées à partir de la forme d'onde. Les barres lues sont allumées. Un clic ou un glissé avance dans le son. Au survol, les barres sous la souris montent, comme le « kapas » de l'accueil, et un repère affiche le temps visé. Quand on change de son, les barres se reforment vers la nouvelle forme d'onde. Tout en `transform` et `opacity` : la progression se dessine avec une couche « allumée » révélée par une translation, pas en changeant chaque barre à chaque image.
- **La liste** : numéro, titre, statut, BPM, tonalité, durée, téléchargement ; liens Spotify et SoundCloud pour les sorties. Un clic sur une ligne lance le son. Les plus récents en premier.
- Le bouton « Download » selon le mode. Par code : une petite fenêtre à 4 cases. Le curseur avance tout seul, coller 4 chiffres remplit les cases, et la vérification part dès le 4e chiffre. Un mauvais code fait trembler et vider les cases, puis affiche les essais restants. Le bon code lance le téléchargement, avec une coche animée.
- Sans aucun son publié : un message d'attente.
- Le footer de toutes les pages gagne la ligne « Admin? - Log in here. », petite et peu contrastée, vers `/admin`.

### Le lecteur

- Un seul élément `<audio>`, tenu par un composant placé dans `app/layout.tsx` : il survit aux changements de page. La barre de lecture apparaît (glisse vers le haut) à la première écoute, puis reste. Elle ne participe pas aux transitions de page, comme la nav.
- Écoute protégée : HLS natif sur Safari, hls.js (chargé seulement quand il faut) ailleurs. Mode ouvert : l'adresse `hq`.
- **La vitesse** : Super slowed 0,7×, Slowed 0,85×, Normal 1×, Sped up 1,25×, via `playbackRate`, avec la hauteur qui suit la vitesse (`preservesPitch` désactivé, préfixes compris), comme les versions qu'on trouve dans ta niche. Le choix est gardé dans le navigateur et vaut pour tous les sons. Les durées affichées tiennent compte de la vitesse (3:42 en slowed devient 4:21). Le téléchargement reste à la vitesse d'origine.
- Fin d'un son : le suivant de la liste démarre ; arrêt à la fin de la liste.
- Clavier : Espace pour lecture et pause (hors champs de saisie), flèches pour ±5 s. Les commandes de l'écran de verrouillage du téléphone passent par la Media Session API.
- Une écoute est comptée après 30 secondes (ou à la fin d'un son plus court), une fois par son et par onglet.

### Le lien partagé

`/cx/[slug]` a son propre titre et sa propre image d'aperçu, générée par le site : le vumètre du son, son titre et « _CX ». Une pochette jointe y apparaît si elle existe. Le son ne démarre pas tout seul (les navigateurs l'interdisent) : la page l'affiche, prêt à jouer.

### Le bot Discord

- Node.js, TypeScript, discord.js 14, dans `bot/` à la racine du dépôt. Intents : `Guilds`, `GuildMessages`, `MessageContent`.
- Il n'écoute qu'un salon (`CX_CHANNEL_ID`) et qu'un compte (`ADMIN_DISCORD_ID`). Tout le reste est ignoré, boutons compris.
- **Un message avec un fichier audio** (type `audio/*` ou extension wav, aiff, flac, mp3, m4a, aac, ogg, opus) crée un son par fichier audio. Une image jointe devient la pochette.
- **Le texte du message** : sa première ligne donne le titre. Si elle finit par un tempo (`140` ou `140bpm`) et/ou une tonalité (`Fm`, `F#m`, `Bb`, `F minor`…), ces deux infos sont retirées du titre et enregistrées. Sans texte, le titre vient du nom du fichier (`late_night_v3.wav` devient « Late night v3 »).
- Le bot télécharge le fichier tout de suite, l'envoie au site (3 essais espacés en cas d'échec, puis un message d'erreur), et répond au message avec la carte en état « Traitement… ». Il demande l'état au site toutes les 2 secondes (10 minutes au plus), puis met la carte à jour.
- **La carte** : un embed avec titre, durée, format, taille, état (brouillon ou publié), mode, le code en mode code, le lien public une fois publié, et en image l'aperçu du lien partagé, que le bot récupère auprès du site et joint au message.
- **Les boutons** : « Publier » ou « Dépublier », « Mode » (liste des trois modes), « Infos » (fenêtre Discord avec titre, BPM, tonalité, lien Spotify, lien SoundCloud), « Supprimer » (confirmation avant d'effacer).
- **Répondre à la carte avec un nouveau fichier** crée une nouvelle version du même son : même lien, même carte mise à jour.
- Les boutons portent l'identifiant du son et marchent encore après un redémarrage du bot.
- Un changement fait depuis l'admin n'est pas poussé vers Discord : la carte se met à jour au prochain clic sur un de ses boutons. Un son supprimé depuis l'admin affiche « Supprimé » à ce moment-là.

### L'API interne (bot vers site)

Sous `/api/internal/`, avec l'en-tête `Authorization: Bearer <INTERNAL_API_TOKEN>`. Toute requête qui porte l'en-tête `cf-connecting-ip` (donc venue par Cloudflare) est refusée, même avec le bon jeton.

| Requête | Effet |
|---|---|
| `POST /tracks` | crée un son ; le corps est le fichier brut, les infos passent en en-têtes |
| `GET /tracks/:id` | l'état du son, pour la carte |
| `PATCH /tracks/:id` | publier, dépublier, changer le mode ou les infos |
| `POST /tracks/:id/version` | nouvelle version du fichier |
| `POST /tracks/:id/cover` | pochette |
| `DELETE /tracks/:id` | suppression du son et de ses fichiers |
| `GET /tracks/:id/card.png` | l'image de la carte |

Les changements de données rafraîchissent le cache de la page _CX : `revalidateTag` (avec un profil d'expiration) dans les routes, `updateTag` dans les actions de l'admin.

### L'admin

- `/admin/login` : un seul bouton « Continue with Discord ». Le site redirige vers Discord (portée `identify`, paramètre `state` vérifié par cookie), échange le code, lit l'identifiant du compte et le compare à `ADMIN_DISCORD_ID`. Si c'est toi, il crée une session : un jeton aléatoire de 32 octets dans un cookie `httpOnly`, `SameSite=Lax`, et `Secure` en production seulement, pour que la connexion marche aussi en développement sur `http://localhost`, valable 30 jours, et seul son hash en base. Sinon, une page « This account can't open the admin », sans session.
- `/admin` : tous les sons, brouillons compris, avec état, mode, code, écoutes et téléchargements. Pour chacun : publier ou dépublier, changer le mode ou le code, modifier les infos, copier le lien, remplacer le fichier, supprimer avec confirmation. Plus une zone pour déposer un nouveau son, 100 Mo au plus à cause de Cloudflare, envoyé à `/api/admin/tracks`.
- Chaque page et chaque action vérifient la session côté serveur : une action serveur est une adresse publique comme une autre. Un bouton « Log out » supprime la session.
- Même style que le site, sur la surface de nuit.

### L'hébergement

- `compose.yaml` à la racine du dépôt, avec quatre services :
  - `db` : `postgres:18`. Vérifier le chemin du volume, qui a changé dans l'image 18.
  - `web` : construit depuis `kaportfolio/Dockerfile`, avec Next.js en mode `standalone`, ffmpeg installé, le volume `media`, et les migrations Drizzle lancées au démarrage, avant le serveur.
  - `bot` : construit depuis `bot/Dockerfile`.
  - `cloudflared` : `tunnel run` avec le jeton du tunnel ; nom d'hôte public `kapas3t.com` vers `http://web:3000`.
- Les secrets dans un fichier `.env` jamais commité, avec un `.env.example` : `POSTGRES_PASSWORD`, `DATABASE_URL`, `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `ADMIN_DISCORD_ID`, `CX_CHANNEL_ID`, `INTERNAL_API_TOKEN`, `MEDIA_SIGNING_SECRET`, `MEDIA_DIR`, `SITE_INTERNAL_URL` (l'adresse du site vue par le bot : `http://web:3000` en production, `http://localhost:3000` en développement), `TUNNEL_TOKEN`, `PUBLIC_URL`, `GITHUB_TOKEN`.
- Les sauvegardes, la base (`pg_dump`) et le volume `media`, sont à prévoir sur le homelab. La documentation l'explique.
- La section « Mettre en ligne » de `kaportfolio/README.md`, écrite pour Vercel, est remplacée par cette installation.

### En développement

- Postgres dans Docker sur ta machine (le même `compose.yaml`, service `db` seul), ou une base du homelab via `DATABASE_URL`.
- `npm run dev` pour le site, avec un dossier `media` local.
- Le bot en local avec une deuxième application Discord « dev » et un salon de test, pour ne jamais faire tourner deux bots sur le même jeton.

### Les tests

- Tests unitaires : la lecture du message Discord (titre, BPM, tonalité), les signatures d'adresses et leur expiration, la limite d'essais du code, les requêtes partielles, la génération du slug.
- Un test d'intégration du traitement avec un court son généré par ffmpeg : forme d'onde, HLS chiffré lisible avec la clé, FLAC.
- Une vérification dans le navigateur avant la livraison : lecture, vitesse, avance dans le son, code, mode ouvert, téléphone, mouvement réduit.

## Laissé à qui construit

- La mise en page exacte de l'admin, dans le style du site.
- Les noms internes, l'organisation des fichiers du code, le découpage des composants.
- Le réglage fin des animations, dans les règles du site.
- Le détail du schéma Drizzle et des migrations.

## Ce qu'il te faut préparer

1. **Pour la base en développement** : activer l'intégration WSL de Docker Desktop (Paramètres, Resources, WSL integration), ou me donner une adresse de base sur le homelab.
2. **Les applications Discord**, une « prod » et une « dev », dans le portail développeur :
   - le jeton du bot, avec « Message Content Intent » activé ;
   - l'identifiant client et le secret client ;
   - les adresses de retour OAuth2 : `http://localhost:3000/api/auth/discord/callback` (dev) et `https://kapas3t.com/api/auth/discord/callback` (prod) ;
   - l'invitation du bot sur ton serveur avec les permissions : voir le salon, envoyer des messages, intégrer des liens, joindre des fichiers, lire l'historique.
3. **Les identifiants** : ton compte et le salon (mode développeur de Discord, puis « Copier l'identifiant »).
4. **Pour la mise en ligne, plus tard** : un tunnel Cloudflare et son jeton.

## Les choix faits par moi, à vérifier

- Les vitesses : 0,7×, 0,85×, 1×, 1,25×, avec la hauteur qui suit.
- La qualité réduite : AAC 128 kb/s.
- Le code : 5 essais, puis 15 minutes d'attente.
- Le slug figé à la première publication.
- « Sortie » égale « a au moins un lien Spotify ou SoundCloud ».
- Le son suivant qui démarre à la fin d'un son.
- Une écoute comptée à 30 secondes.
- Les brouillons qui ne s'écoutent que depuis l'admin, jamais sur la page publique.
- Les cartes Discord qui ne se mettent à jour qu'au prochain clic, pas quand tu changes quelque chose dans l'admin.
- Le traitement des fichiers dans le serveur du site plutôt que dans un conteneur à part.
- La connexion Discord codée dans le site plutôt qu'avec une bibliothèque.
