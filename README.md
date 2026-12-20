# Le portfolio

## idée principale :

Site internet avec un style très épuré dans le style de apple, très loin dans la tech, scroll dynamique 

Page principale : Mon portfolio avec un peut de talk sur moi, mon chemin mes certifications mes projets

Ajouter une autre page a mon site web où je fais essentiellement un  linktree qui redirige vers mon soundcloud, spotify etc,… ET last but not least : implémenter un système ou je peut uploader / faire écouter aux visiteurs mes musiques unreleased ! Peut-être meme faire un bot que j’installe sur mon PC à la maison et qui upload tout seul les les nouvelles tracks

Cahier des charges 

- [ ] Imaginer l’ogranisation des pages et faire des sketchs page par page
- [ ] Recherche et documentation
- [ ] Homepage & about 
- [ ] Kapas3T page : là ou je mets ce qui est en rapport avec l’informatique
- [ ] _CX page : là ou je mets ce qui est en rapport avec la musique et le graphic design
- [ ] bot auto upload
- [ ] le linktree

---

## Ce que contient ce dépôt

| Dossier | Contenu |
|---|---|
| [`kaportfolio/`](kaportfolio/) | Le site, une app Next.js. Sa documentation : [`kaportfolio/README.md`](kaportfolio/README.md). |

Les prochaines parties du projet, comme le bot d'upload qui tournera sur le PC de la maison, auront leur propre dossier à côté de `kaportfolio/`.

## Lancer le site

```sh
cd kaportfolio
npm install
npm run dev   # http://localhost:3000
```

## Où on en est (20 décembre 2026)

| Partie | État |
|---|---|
| Accueil | Fait : hero, manifeste, passage de Kapas3T à _CX, projets choisis, contact |
| About | En partie : le manifeste et la présentation de Kapas3T. Le parcours et les certifications attendront. |
| Page Kapas3T (`/code`) | Faite : tableau de bord GitHub en direct |
| Page _CX | À faire, c'est la prochaine étape |
| Linktree | À faire |
| Lecteur des inédits et bot d'upload | À faire |
| Mise en ligne | À faire : Vercel avec `kaportfolio` comme dossier racine, domaine kapas3t.com chez Cloudflare |

## Historique

Le projet a commencé avec Astro (commit `5c3bd91`), puis il est passé à Next.js. Jusqu'au 20 décembre 2026, le site était à la racine du dépôt ; il est maintenant dans `kaportfolio/`, et le dépôt suit tout le dossier du projet.
