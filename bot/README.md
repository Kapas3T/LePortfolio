# Le bot Discord de _CX

Le bot sert à mettre tes sons en ligne depuis Discord. Tu postes un son dans ton salon : le bot l'envoie au site, qui en fait un brouillon, et répond par une carte. Les boutons de la carte servent ensuite à tout gérer. Rien n'est public tant que tu n'as pas appuyé sur « Publish ».

Le bot n'écoute qu'un salon (`CX_CHANNEL_ID`) et qu'un compte, le tien (`ADMIN_DISCORD_ID`). Il ignore tous les autres messages : ceux des autres comptes, ceux des autres salons et ceux des bots. Si quelqu'un d'autre appuie sur un bouton, il reçoit « This isn't yours. », visible par lui seul, et rien ne change.

Stack : Node.js, TypeScript, discord.js 14. Le bot parle au site par son API interne (`/api/internal/`), avec le jeton `INTERNAL_API_TOKEN`.

## Poster un son

**Le texte du message.** Sa première ligne donne le titre. Si elle se termine par un tempo (`140` ou `140bpm`) ou une tonalité (`Fm`, `F#m`, `Bb`, `F minor`…), ou les deux, le bot les retire du titre et les enregistre à part.

| Texte | Titre | BPM | Tonalité |
|---|---|---|---|
| `Titre 140 Fm` | Titre | 140 | Fm |
| `Late night prod \| F minor` | Late night prod | | Fm |
| `Late night prod - 92 - C#m` | Late night prod | 92 | C#m |
| `I Am` | I Am | | |

Une tonalité seule ne compte que derrière un séparateur (`|`, `-`, `·`, `,`) : sinon, « I Am » ou « Plan A » perdraient leur dernier mot. Sans texte, le titre vient du nom du fichier (`late_night_v3.wav` devient « Late night v3 »). Un titre de plus de 100 caractères est coupé et finit par « … ».

**Les fichiers.** Sont acceptés les fichiers audio (`audio/*`, ou les extensions wav, aiff, flac, mp3, m4a, aac, ogg, opus) et, pour la pochette, les images JPG, PNG ou WebP.

- Un son seul : une carte, avec le titre, le BPM et la tonalité du texte.
- Un son et une image : l'image devient la pochette.
- Plusieurs sons dans un seul message : une carte par son. Le texte est ignoré, chaque titre vient du nom de son fichier, et les images sont ignorées.
- Un message sans son, qui ne répond pas à une carte, est ignoré.

**Répondre à une carte** (clic droit sur la carte, puis « Répondre ») :

- avec un fichier audio : c'est une nouvelle version du même son, avec le même lien et la même carte. Si le son est publié, l'ancienne version reste en écoute jusqu'à ce que la nouvelle soit prête ;
- avec une image seule : c'est la nouvelle pochette ;
- avec les deux : nouvelle version et nouvelle pochette.

Le texte d'une réponse est ignoré : pour changer le titre, utilise « Infos ». Une réponse avec plusieurs sons crée de nouveaux sons, comme un message normal. Si la version ou la pochette est refusée, le bot répond sous ton message avec la raison, et la carte ne change pas. Si le son a été supprimé entre-temps (depuis l'admin, par exemple), la carte passe en « Deleted » et le bot répond que tes fichiers n'ont pas été utilisés.

## La carte

La carte passe par trois états : « Receiving… » pendant l'envoi, « Processing… » pendant que le site prépare le son, puis le brouillon avec son image (l'aperçu du lien partagé). Elle montre la durée, le format, la taille, l'état (Draft ou Published), le mode de téléchargement, le code en mode code et le lien public une fois publié.

| Bouton | Effet |
|---|---|
| Publish / Unpublish | Publie le son sur `/cx` ou le retire |
| Infos | Ouvre une fenêtre avec le titre, le BPM, la tonalité, le lien Spotify et le lien SoundCloud. Une valeur refusée par le site (un BPM de 999, par exemple) est expliquée en privé |
| Refresh | Redessine la carte avec l'état actuel du son sur le site. Toujours actif |
| Delete | Demande confirmation (« Delete for good »), puis efface le son, ses fichiers et ses statistiques. La carte devient « Deleted ». Toujours actif, même pendant le traitement |
| Le menu du mode | Stream only, Download with code (un code à 4 chiffres est créé) ou Free download |

Tant qu'aucune version n'est en ligne (la première en traitement, ou son traitement a échoué), seuls « Refresh » et « Delete » sont actifs : une carte n'est jamais bloquée. Quand une nouvelle version d'un son déjà en ligne est en traitement ou a échoué, la carte le dit (« Processing… » ou « Failed: … ») et tous ses boutons restent actifs : c'est l'ancienne version qui est écoutée.

Les boutons portent l'identifiant du son : ils marchent encore après un redémarrage du bot. Un changement fait depuis l'admin n'est pas envoyé à Discord. La carte reprend l'état du site quand tu appuies sur « Refresh », « Publish » ou « Unpublish », quand tu changes le mode ou quand tu enregistres la fenêtre « Infos », même si le site refuse le changement. Ouvrir « Infos » ou « Delete » ne la redessine pas. Un son supprimé depuis l'admin fait passer la carte en « Deleted » au premier de ces clics, et aussi à l'ouverture d'« Infos » ou de « Delete ».

**Quand ça se passe mal :**

- Si l'envoi échoue, le bot réessaie trois fois (après 2 s, 5 s puis 10 s) en retéléchargeant le fichier depuis Discord à chaque essai. S'il échoue encore, la carte affiche « Upload failed » avec la raison : poste le fichier à nouveau. Un fichier refusé par le site (pas un son, trop gros) échoue tout de suite.
- Une connexion bloquée ne fait pas attendre le bot indéfiniment : un téléchargement depuis Discord ou un envoi au site abandonne après 10 minutes, les autres appels au site après 30 s. L'abandon compte comme une erreur de réseau, donc l'envoi est réessayé comme ci-dessus.
- Si le son est toujours en traitement au bout de 10 minutes, la carte l'indique : « Still processing after 10 minutes. Check the admin. » Le son n'est pas perdu, le site continue (ou reprend au redémarrage). Appuie sur « Refresh » plus tard pour mettre la carte à jour, ou suis le son dans l'admin (`/admin`).

## Les réglages

Cinq variables d'environnement, toutes obligatoires. S'il en manque une, le bot s'arrête au démarrage avec `Missing environment variables: …`, qui donne leurs noms et jamais leurs valeurs.

| Variable | Contenu |
|---|---|
| `DISCORD_BOT_TOKEN` | Le jeton du bot (portail développeur, onglet Bot) |
| `CX_CHANNEL_ID` | L'identifiant du salon où tu postes tes sons |
| `ADMIN_DISCORD_ID` | L'identifiant de ton compte Discord |
| `SITE_INTERNAL_URL` | L'adresse du site vue par le bot : `http://web:3000` en production, `http://localhost:3000` en développement |
| `INTERNAL_API_TOKEN` | Le même jeton que celui du site (`kaportfolio/.env.local` en développement) |

Le modèle est dans `.env.example`. Le fichier `.env` n'est jamais commité. Le bot écrit une ligne par action (`created track …`, `published …`, `upload of … failed after 4 tries: …`), jamais un jeton ni le contenu d'un fichier.

## Préparer Discord

Il faut deux applications Discord : une « prod » et une « dev ». On ne fait jamais tourner deux bots sur le même jeton. Pour chacune, dans le [portail développeur](https://discord.com/developers/applications) :

1. **New Application**, puis un nom (par exemple « _CX » et « _CX dev »).
2. **Onglet Bot** :
   - « Reset Token », puis copie le jeton dans `DISCORD_BOT_TOKEN`. Il ne s'affiche qu'une fois ;
   - dans « Privileged Gateway Intents », active **Message Content Intent**. Sans lui, le bot ne voit ni le texte ni les fichiers des messages.
3. **Onglet OAuth2**, pour la connexion à l'admin du site (ces valeurs vont au site, pas au bot) :
   - « Client ID » va dans `DISCORD_CLIENT_ID`, et « Client Secret » (« Reset Secret ») dans `DISCORD_CLIENT_SECRET` ;
   - dans « Redirects », ajoute `http://localhost:3000/api/auth/discord/callback` pour l'application dev et `https://kapas3t.com/api/auth/discord/callback` pour l'application prod.
4. **Inviter le bot sur ton serveur** : ouvre cette adresse, en mettant l'identifiant client de l'application, et choisis le serveur :

   ```
   https://discord.com/oauth2/authorize?client_id=<CLIENT_ID>&scope=bot&permissions=117760
   ```

   `117760` correspond à cinq permissions : voir les salons, envoyer des messages, intégrer des liens, joindre des fichiers et voir les anciens messages. Si le salon est privé, ajoute le bot (ou son rôle) aux membres du salon.
5. **Les identifiants** : dans Discord, Paramètres utilisateur, Avancés, active le **Mode développeur**. Ensuite :
   - clic droit sur le salon, « Copier l'identifiant du salon », pour `CX_CHANNEL_ID`. Le bot prod écoute ton vrai salon, le bot dev un salon de test ;
   - clic droit sur ton nom, « Copier l'identifiant de l'utilisateur », pour `ADMIN_DISCORD_ID` (le même pour le bot et pour le site).

## En développement

1. Lance le site : la base (`docker compose -f compose.dev.yaml up -d db` à la racine du dépôt), puis `npm run dev` dans `kaportfolio/`. Son `.env.local` doit contenir `INTERNAL_API_TOKEN`.
2. Dans `bot/` : `npm install`.
3. Copie `.env.example` en `.env` et remplis-le avec le jeton de l'application **dev**, le salon de test, ton identifiant, `SITE_INTERNAL_URL=http://localhost:3000` et le même `INTERNAL_API_TOKEN` que `kaportfolio/.env.local`.
4. `npm run dev` : le bot lit `.env`, affiche `Ready as <nom du bot>` et redémarre à chaque modification du code.
5. Poste un WAV dans le salon de test avec le texte « Test 140 Fm ».

| Commande | Effet |
|---|---|
| `npm run dev` | Lance le bot avec `.env`, et le relance à chaque modification |
| `npm test` | Lance les tests (Vitest), avec un faux site et de faux messages Discord |
| `npx tsc --noEmit` | Vérifie les types |
| `npm run build` | Compile dans `dist/` |
| `npm start` | Lance `dist/index.js`. Ne lit pas `.env` : les variables viennent de l'environnement, comme en production |

Le bot s'arrête proprement sur `SIGTERM` ou `SIGINT` (Ctrl+C).

## Où est quoi

| Fichier | Rôle |
|---|---|
| `src/index.ts` | Le client Discord : intents, branchement des messages et des boutons, arrêt |
| `src/handlers.ts` | Ce que le bot fait d'un message, d'un bouton, du menu et de la fenêtre Infos |
| `src/site.ts` | Le client de l'API interne du site et les nouveaux essais |
| `src/poll.ts` | L'attente du traitement (toutes les 2 s, 10 minutes au plus) |
| `src/card.ts` | Les cartes et les identifiants des boutons |
| `src/parse.ts` | La lecture du texte du message (titre, BPM, tonalité) |
| `src/files.ts` | Ce qui compte comme un son ou une image |
| `src/config.ts` | La lecture des variables d'environnement |
