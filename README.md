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

| Dossier ou fichier | Contenu |
|---|---|
| [`kaportfolio/`](kaportfolio/) | Le site, une app Next.js : l'accueil, `/code`, la page `/cx` avec son lecteur, et l'admin. Sa documentation : [`kaportfolio/README.md`](kaportfolio/README.md). |
| [`bot/`](bot/) | Le bot Discord qui met les sons en ligne. Sa documentation : [`bot/README.md`](bot/README.md). |
| [`compose.yaml`](compose.yaml) | La pile du homelab : base Postgres, site, bot et tunnel Cloudflare. |
| [`compose.dev.yaml`](compose.dev.yaml) | Seulement la base Postgres, pour développer. |
| [`.env.example`](.env.example) | Les variables de `compose.yaml`. |
| [`deploy/deploy.sh`](deploy/deploy.sh) | La mise en ligne sur le homelab : sauvegarde, reconstruction, vérification, retour à la version d'avant si ça rate. |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Les vérifications à chaque push (lint, types, tests, build), puis la mise en ligne automatique sur le KaNas pour `main`. |

## Lancer le site

```sh
docker compose -f compose.dev.yaml up -d db   # la base de développement
cd kaportfolio
npm install
npm run dev   # http://localhost:3000
```

Les variables du développement sont dans `kaportfolio/.env.example`.

## Où on en est (22 décembre 2026)

| Partie | État |
|---|---|
| Accueil | Fait : hero, manifeste, passage de Kapas3T à _CX, projets choisis, contact |
| About | En partie : le manifeste et la présentation de Kapas3T. Le parcours et les certifications attendront. |
| Page Kapas3T (`/code`) | Faite : tableau de bord GitHub en direct |
| Page _CX (`/cx`) | Faite : lecteur, vitesse, téléchargement, accès par code ou ouvert |
| Bot d'upload | Fait : les sons postés dans un salon Discord deviennent des brouillons |
| Admin (`/admin`) | Fait : connexion Discord, publication, versions, suppression |
| Linktree | À faire |
| CI/CD | Fait : vérifications à chaque push, mise en ligne automatique de `main` sur le KaNas |
| Mise en ligne | À faire : le `.env` et le runner GitHub sur le KaNas, puis le tunnel, voir ci-dessous |

## Mettre en ligne

Le site tourne sur le homelab (le KaNas) avec `compose.yaml`, derrière un tunnel Cloudflare (kapas3t.com). Chaque push sur `main` qui passe les vérifications y est mis en ligne tout seul. Le pas-à-pas (fichier `.env`, tunnel, sauvegardes, mises à jour) est dans la section « Mettre en ligne » de [`kaportfolio/README.md`](kaportfolio/README.md#mettre-en-ligne), et le CI/CD dans « [Déploiement automatique](kaportfolio/README.md#déploiement-automatique) ».

## Historique

Le projet a commencé avec Astro (commit `5c3bd91`), puis il est passé à Next.js. Jusqu'au 20 décembre 2026, le site était à la racine du dépôt ; il est maintenant dans `kaportfolio/`, et le dépôt suit tout le dossier du projet.
