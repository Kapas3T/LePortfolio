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
| `npm run build` | Construit la version de production |
| `npm start` | Sert la version construite |

Avant de pousser : `npm run lint`, `npx tsc --noEmit` et `npm run build` doivent passer.

Une seule variable d'environnement, facultative : `GITHUB_TOKEN`. Elle fait passer la limite de l'API GitHub de 60 à 5 000 appels par heure. Sans elle, la page `/code` fonctionne aussi, puisque ses données sont gardées une heure en cache.

## Les pages

| Adresse | Fichier | Contenu |
|---|---|---|
| `/` | `app/page.tsx` | Le hero, le manifeste, le passage de Kapas3T (jour) à _CX (nuit), les projets choisis, le contact |
| `/code` | `app/code/page.tsx` | Le côté code : tableau de bord GitHub en direct (chiffres, calendrier des contributions, projets récents, heures de commit, langages, derniers commits) |
| toute autre adresse | `app/not-found.tsx` | La page 404 |

## Où est quoi

```text
app/
  layout.tsx            police, métadonnées (titre, aperçus de lien), nav et défilement fluide
  page.tsx              l'accueil
  code/page.tsx         la page Kapas3T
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
lib/
  github.ts             tout ce que la page /code lit sur GitHub
  calendar.ts           l'année en cours et l'année d'études
public/work/            les aperçus des projets choisis
design/og/              les modèles des images d'aperçu de lien
```

## Changer le contenu

**Les projets choisis.** Ils sont dans le tableau `WORK` de `components/WorkList.tsx` : titre, type, année, lien vers le dépôt et image d'aperçu. Sans `href`, la ligne n'est pas un lien (c'est le cas de « This website », dont le dépôt est privé). L'aperçu est un JPEG de 704 × 480 px dans `public/work/`, tiré d'une capture du projet.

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

- `nav-forward` pour aller vers `/code` : la page glisse vers la gauche ;
- `nav-back` pour revenir à l'accueil : la page glisse vers la droite.

Le CSS de ces animations est à la fin de `app/globals.css`. La nav ne bouge pas pendant la transition. Les boutons Précédent et Suivant du navigateur changent de page sans animation : c'est le comportement prévu de React et Next.js.

Pour une nouvelle page : entourer son `<main>` de `<PageTransition>`, et ajouter `transitionTypes={["nav-forward"]}` (ou `nav-back`) aux liens qui y mènent ou en partent. Pour la nav, c'est la fonction `direction` de `components/Nav.tsx` qui choisit.

## Les données GitHub

`lib/github.ts` fait trois appels à l'API publique de GitHub (le profil, les dépôts, les commits) et lit le calendrier public des contributions sur github.com. Le tout est gardé une heure en cache ; si GitHub ne répond pas, seulement quelques minutes, pour réessayer vite.

- Seuls les dépôts publics et personnels comptent : pas les forks, ni le dépôt du README de profil.
- Les descriptions viennent telles quelles de GitHub : une faute se corrige sur GitHub.
- Le calendrier est lu dans le code HTML de github.com. Si GitHub change sa page, il disparaît simplement de `/code` jusqu'à ce que `getDays()` soit adapté.

## Mettre en ligne

Le site est prévu pour [Vercel](https://vercel.com) :

1. Importer le dépôt GitHub `Kapas3T/LePortfolio`, avec `kaportfolio` comme dossier racine (Root Directory). Vercel reconnaît Next.js tout seul.
2. Facultatif : ajouter `GITHUB_TOKEN` dans les variables d'environnement du projet.
3. Ajouter le domaine `kapas3t.com` dans Vercel, puis créer dans Cloudflare les enregistrements DNS que Vercel indique, en mode « DNS only » (nuage gris). Les enregistrements MX du routage des mails ne changent pas.

## AGENTS.md

Ce fichier est écrit par `next dev` : ce sont les consignes de Next.js pour les assistants de code. Il faut le garder et le committer tel quel.
