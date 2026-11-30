# Idées d'amélioration de GeekCollection (Android)

Propositions rédigées le 30/11/2026 à partir de l'état de l'application (version 1.0.0) et de l'API v1
du site. Chaque idée indique son **intérêt**, son **effort** et si elle demande une **évolution de
l'API** (dépôt `geekcollection`, voir `API.md`) ou seulement de l'application.

Légende de l'effort : 🟢 quelques heures · 🟡 une à deux journées · 🔴 plusieurs jours.
✅ réalisé (voir la note « Réalisé » dans l'idée).

## Sommaire

| # | Idée | Effort | API à faire évoluer |
|---|---|---|---|
| 1 | ✅ [APK plus léger (80 Mo → ~25 Mo)](#1-apk-plus-léger) | 🟢 | non |
| 2 | ✅ [Numéro de version automatique](#2-numéro-de-version-automatique) | 🟢 | non |
| 3 | [Mode sombre](#3-mode-sombre) | 🟢 | non |
| 4 | [Vue en grille des jaquettes](#4-vue-en-grille-des-jaquettes) | 🟡 | non |
| 5 | [Filtres supplémentaires](#5-filtres-supplémentaires) | 🟡 | non |
| 6 | [« Que regarder ce soir ? »](#6-que-regarder-ce-soir-) | 🟢 | non |
| 7 | ✅ [Écran Statistiques](#7-écran-statistiques) | 🟡 | non |
| 8 | ✅ (en partie) [Indicateur hors ligne et âge de la copie](#8-indicateur-hors-ligne-et-âge-de-la-copie) | 🟢 | non |
| 9 | [Tests automatisés](#9-tests-automatisés) | 🟡 | non |
| 10 | [Compilation de l'APK par GitHub Actions](#10-compilation-de-lapk-par-github-actions) | 🟡 | non |
| 11 | [Clé de signature propre](#11-clé-de-signature-propre) | 🟢 | non |
| 12 | [Synchronisation incrémentale](#12-synchronisation-incrémentale) | 🟡 | **oui** |
| 13 | [Détails des prêts](#13-détails-des-prêts) | 🟡 | **oui** |
| 14 | [Scanner un code-barres en magasin](#14-scanner-un-code-barres-en-magasin) | 🔴 | **oui** |
| 15 | [Marquer un film comme vu](#15-marquer-un-film-comme-vu) | 🔴 | **oui** (écriture) |
| 16 | [Tablette et paysage](#16-tablette-et-paysage) | 🟡 | non |
| 17 | [Accessibilité](#17-accessibilité) | 🟢 | non |

Ordre conseillé : 1, 2 et 11 d'abord (distribution), puis 3, 6 et 8 (gains rapides pour l'usage), puis 9 et
10 avant les évolutions plus lourdes.

---

## Distribution et qualité

### 1. APK plus léger

**Constat** : l'APK pèse 80 Mo. Il contient les bibliothèques natives pour quatre architectures
(`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`) alors que le téléphone n'en utilise qu'une ; `x86` et
`x86_64` ne servent qu'aux émulateurs.

**Proposition** : ne compiler que `arm64-v8a` (tous les téléphones récents, dont le moto g34), avec
`reactNativeArchitectures=arm64-v8a` dans `gradle.properties`. Comme `android/` est généré, le réglage
se fait par le module `expo-build-properties` dans `app.json`, ou par un petit plugin de configuration.

**Gain** : environ trois fois plus léger, installation plus rapide.

> **Réalisé le 30/11/2026** : `buildArchs: ["arm64-v8a"]` dans le plugin `expo-build-properties`
> (`app.json`) ; `build_apk.sh` relance `expo prebuild` à chaque compilation pour l'appliquer.

### 2. Numéro de version automatique

**Constat** : `app.json` reste à `1.0.0` et le `versionCode` Android n'augmente pas. On ne sait pas
quelle version est installée sur le téléphone, et Android peut refuser une mise à jour si le
`versionCode` baisse un jour.

**Proposition** : dans `build_apk.sh`, calculer le `versionCode` à partir du nombre de commits
(`git rev-list --count HEAD`) et afficher la version et le commit dans « Mon compte » (l'écran affiche
déjà la version).

> **Réalisé le 30/11/2026** : `app.config.js` calcule le `versionCode` (nombre de commits) et
> enregistre le commit et la date de compilation ; « Mon compte » affiche par exemple
> « GeekCollection 1.0.0 · build 12 (447f512) · 30 nov., 19:49 ». L'APK de `dist/` porte le numéro.

### 9. Tests automatisés

**Constat** : aucun test. Les règles délicates (recherche sans accents, tri des dates nulles, repli
`formats` → `format`, nouvelles tentatives réseau, distinction `invalid_token` / `missing_token`) ne
sont vérifiées que par TypeScript.

**Proposition** : Jest (`jest-expo`) avec des tests unitaires sur `src/utils/format.ts` et
`src/api/client.ts` (avec un `fetch` simulé), puis quelques tests d'écran avec React Native Testing
Library (connexion, filtre, fiche).

### 10. Compilation de l'APK par GitHub Actions

**Proposition** : un workflow qui, à chaque push sur `master`, lance TypeScript, le lint et les tests,
compile l'APK et le joint à une *release* GitHub. Le téléphone peut alors installer la dernière version
sans passer par le PC ni le câble USB.

**Dépend de** : la clé de signature (idée 11), à stocker dans les secrets du dépôt.

### 11. Clé de signature propre

**Constat** : l'APK « release » est signé avec la clé de débogage générée par Expo. Une clé différente
(autre PC, `android/` régénéré ailleurs) oblige à désinstaller l'application, ce qui efface la
connexion et la copie locale (`install_on_phone.sh` le signale).

**Proposition** : créer une clé de signature dédiée (`keytool`), la garder hors du dépôt (`*.jks` est
déjà ignoré), et la brancher à la compilation par un plugin de configuration.

---

## Usage quotidien

### 3. Mode sombre

**Constat** : `app.json` force `"userInterfaceStyle": "light"` et les couleurs sont fixes
(`src/theme.ts`).

**Proposition** : passer à `"automatic"`, définir une palette sombre (fond gris-900, cartes gris-800,
indigo conservé pour l'en-tête) et lire le thème avec `useColorScheme()`. Les jaquettes ressortent mieux
sur fond sombre.

### 4. Vue en grille des jaquettes

**Proposition** : un bouton dans l'en-tête bascule entre la liste actuelle et une grille de jaquettes
(3 colonnes en portrait), plus proche d'une étagère. Le choix est mémorisé sur le téléphone.

**Point d'attention** : garder des cellules de taille fixe pour conserver le défilement fluide sur 1 466
exemplaires.

### 5. Filtres supplémentaires

L'API renvoie déjà ces champs ; l'application ne les filtre pas encore :

| Filtre | Champ de l'API |
|---|---|
| Boîtier (SteelBook, DigiBook, Coffret) | `packaging` |
| Type d'œuvre (séries, documentaires, concerts…) | `movie.work_type` |
| Emplacement de rangement | `location` |
| État | `condition` |
| Décennie de sortie | `movie.year` |
| Pays de production | `movie.countries` |

**Proposition** : un panneau « Filtres » (feuille qui monte du bas) plutôt que d'allonger la rangée
d'étiquettes, avec le nombre d'exemplaires en face de chaque valeur et un bouton « Effacer ».

### 6. « Que regarder ce soir ? »

**Proposition** : un bouton qui tire au hasard un film **pas encore vu** et non prêté, en tenant compte
des filtres en cours (par exemple : une 4K, ou un film des années 80), puis ouvre sa fiche. Un second
appui en propose un autre.

**Effort** : faible ; tout est déjà dans la copie locale.

### 7. Écran Statistiques

**Proposition** : reprendre sur le téléphone les graphiques du site, calculés depuis la copie locale :
répartition par format (un combo compte dans chaque support, comme sur le site), par décennie, par type
d'œuvre, proportion de films vus, réalisateurs les plus présents. Un appui sur une part ouvre la liste
filtrée.

> **Réalisé le 30/11/2026** : `src/app/stats.tsx`, ouvert par le bouton 📊 de l'en-tête. Chiffres
> clés (exemplaires, œuvres, prêtés), part des œuvres vues, puis barres par format, décennie, type
> d'œuvre, boîtier, réalisateur (10 premiers) et année d'ajout. Les œuvres possédées en plusieurs
> exemplaires ne comptent qu'une fois, sauf pour les formats et les boîtiers. Un appui sur un format
> ouvre la liste filtrée.

### 8. Indicateur hors ligne et âge de la copie

**Constat** : hors ligne, l'application affiche la copie locale ; l'heure de la dernière
synchronisation n'est visible qu'en cas d'erreur ou dans « Mon compte ».

**Proposition** : une ligne discrète sous le compteur (« Synchronisée il y a 2 h ») et une
synchronisation automatique au retour au premier plan quand la copie a plus de quelques heures.

> **Réalisé en partie le 30/11/2026** : sous le compteur, « Synchronisée il y a 5 min » (mis à jour
> chaque minute), « Synchronisation… » pendant le chargement, et ⚠ en orange quand la dernière
> synchronisation a échoué. Reste à faire : la synchronisation automatique au retour au premier plan.

### 16. Tablette et paysage

**Constat** : l'orientation est bloquée en portrait.

**Proposition** : autoriser le paysage et, sur un grand écran, afficher la liste et la fiche côte à
côte.

### 17. Accessibilité

**Proposition** : libellés pour le lecteur d'écran (TalkBack) sur les lignes de la liste (« Cloverfield,
2008, Blu-ray, vu »), les jaquettes et les étiquettes de filtre ; respect de la taille de police
système, en vérifiant que les lignes de hauteur fixe ne coupent pas le texte.

---

## Évolutions qui demandent l'API

Ces idées passent d'abord par le dépôt du site : nouvelle route ou nouveau champ en `v1` s'ils restent
compatibles (voir `API.md`, « Règles de compatibilité »).

### 12. Synchronisation incrémentale

**Constat** : chaque synchronisation recharge toute la bibliothèque (15 pages de 100 pour 1 466
exemplaires), sur un réseau qui coupe parfois des connexions.

**Proposition** :

- API : un paramètre `updated_since` sur `/api/v1/library` et une route des exemplaires supprimés
  depuis une date (ou un champ `updated_at` et une liste des identifiants actuels) ;
- application : ne demander que ce qui a changé depuis la dernière synchronisation, et garder le
  rechargement complet en secours.

### 13. Détails des prêts

**Constat** : l'API ne dit que `loaned: true/false`.

**Proposition** : ajouter à qui et depuis quand l'exemplaire est prêté (`loan: {borrower, since}`),
puis un écran « Mes prêts » trié par ancienneté, pour penser à récupérer les films.

### 14. Scanner un code-barres en magasin

**Usage** : en brocante ou en magasin, scanner le code-barres d'un DVD pour savoir tout de suite si on
l'a déjà, et dans quelle édition.

- Application : `expo-camera` lit l'EAN ;
- API : rechercher un exemplaire par EAN, si le site enregistre ce code pour les éditions (à vérifier
  dans le catalogue). À défaut, une recherche par titre après lecture reste possible.

### 15. Marquer un film comme vu

**Constat** : l'API est en lecture seule par choix (`API.md`, « Principes »).

**Proposition** : une première route d'écriture limitée (`POST /api/v1/library/{id}/seen`), après
avoir décidé si l'API doit vraiment devenir modifiable. Elle demande des tests d'isolation stricts
(un jeton ne modifie jamais un autre compte) et une gestion hors ligne (file d'actions à rejouer).
