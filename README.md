# Clio — la bibliothèque d'expériences

> **Mode bibliothèque (actuel).** L'interface ne montre que la bibliothèque, rangée en dossiers **6e, 5e, 4e, 3e** : *Mystère en Égypte* (6e), *Le monde des cités grecques* (6e), *Habiter les littoraux* (6e, géographie), *Parc Astérix : deux activités et un débat* (3e, géographie), *Le monument aux morts de Montpellier* (3e, EMC), *URSS de Staline / Allemagne nazie* (3e) et *L'Acropole d'Athènes* (6e). Un clic ouvre l'expérience, sans fiche intermédiaire. L'atelier (import, génération, éditeur, séances) est **masqué, pas supprimé** : il suffit de passer `LIBRARY_ONLY` à `false` en haut de `app/app.js` pour le réafficher.

> **Panneau d'accès.** Code professeur : connu du professeur, jamais écrit dans les fichiers (seule son empreinte SHA-256 est dans `app/clio-auth.js`). Chaque expérience a son lien, son QR, un **QR plein écran** pour le tableau et son propre bouton **Fermer / Rouvrir**, indépendamment des autres.

> **Nom de travail.** Remplacer « Clio » par le nom définitif se fait en une passe (`grep -ri kleo`).

Kléo transforme un cours en **séance interactive** : pages, frise, carte, cartes à retourner, étude de document, quiz noté, dépôt de devoir. Le tout se crée dans le navigateur, s'enregistre sur l'appareil et se partage par lien. Prévu pour être projeté et manipulé sur iPad.

**Version en ligne : [yhglasalle.github.io/clio](https://yhglasalle.github.io/clio/)**

## Ce qui fonctionne en v2

- **Bibliothèque réelle** : créer, dupliquer, renommer, supprimer, filtrer, importer et exporter des séances.
- **Projets invités** : « Mystère en Égypte » (6e) et « Le monde des cités grecques » (6e), fiches, structures et lancement des enquêtes.
- **Structures de séance** : découverte, analyse de document, enquête, révision, évaluation, page blanche.
- **Classe et QR** : panneau professeur, ouverture/fermeture de l'accès au site, QR de séance et QR du projet.
- **Espace élèves** : un portail par niveau (6e, 5e, 3e), des liens uniques, des QR, et des expériences visibles ou masquées depuis Clio.
- **Éditeur fonctionnel** : 9 types de pages, formulaires de contenu, réorganisation, duplication et suppression.
- **Constructeur de quiz** : questions, réponses, bonne réponse, messages de correction, vrai/faux, aperçu immédiat.
- **Mode séance** : score, correction question par question, sommaire, notes du professeur, minuteur, clavier et tactile.
- **Enregistrement local** automatique (localStorage), avec indicateur « Enregistré ».
- **Partage** : lien autonome contenant la séance, export/import `.json`.
- **iPad** : tiroir d'édition tactile, cibles ≥ 44 px, glissement entre les pages.

## Aperçu

| Bibliothèque | Éditeur et constructeur de quiz |
| --- | --- |
| ![Bibliothèque](docs/previews/v2-library.png) | ![Éditeur](docs/previews/v2-quiz-editor.png) |

| Quiz joué sur iPad | Import et réglages |
| --- | --- |
| ![Quiz iPad](docs/previews/v2-ipad-quiz.png) | ![Import](docs/previews/v2-import.png) |

| Résultat du quiz | Partage |
| --- | --- |
| ![Résultat](docs/previews/v2-quiz-result.png) | ![Partage](docs/previews/v2-share.png) |

| Projet invité : Mystère en Égypte | Structures de séance |
| --- | --- |
| ![Fiche projet](docs/previews/v2-project-modal.png) | ![Structures](docs/previews/v2-import-templates.png) |

| Panneau d'accès et QR | Écran élève quand l'accès est fermé |
| --- | --- |
| ![Panneau](docs/previews/v2-prof-panel.png) | ![Séance fermée](docs/previews/v2-student-blocked.png) |

## Classe, QR et verrou

Le panneau d'accès est accessible par le lien **« Panneau »** de la barre latérale, par le pied de page, ou par **« Je suis le professeur »** sur l'écran de blocage.

- **Ouvrir / fermer l'accès** : quand il est fermé, tous les élèves qui ouvrent le site voient « Séance fermée ».
- **Publier une séance** : choisissez la séance, cliquez sur « Publier et générer le QR ». Le QR contient un lien court (`#/join/CODE`) ; les élèves scannent et la séance s'ouvre.
- **QR du projet** : un QR prêt à scanner vers « Mystère en Égypte ».
- **Télécharger le QR** : pour l'imprimer ou le projeter.

La séance et le verrou passent par un broker MQTT public : internet est nécessaire. C'est un **verrou de classe**, pas une protection forte, et il ne faut pas y publier de données personnelles.

## Onglet Test : activité en cours de création

Dans la bibliothèque, chaque matière (Histoire, Géographie, EMC) possède un dossier **Test** à côté de « Toutes les classes » et des niveaux. Une activité en **mode test** reste dans la bibliothèque du professeur mais n'apparaît **jamais dans l'espace élèves** (`eleves/`).

- **Curseur Test dans le panneau** : dans `#/prof`, section **Espace élèves**, chaque ligne d'activité possède désormais **deux petits curseurs** : le curseur visible/masquée habituel (« Visible / Masquée ») et, à sa droite, un second curseur **Test**. Quand Test est activé, l'activité passe en mode test (fond doré, mention « en test », curseur Visible désactivé) et disparaît immédiatement pour les élèves. Le réglage est publié dans le manifeste de l'espace élèves (champ `experiences[id].test`), donc il s'applique à tous les appareils et à la bibliothèque (dossier Test).
- **Valeur par défaut dans `data.js`** : si aucun réglage n'a encore été publié pour une activité, c'est le champ `test: true` de `app/data.js` qui s'applique :

```js
{
  id: 'proj_mon_experience',
  test: true,               // mode test par défaut : visible seulement par le professeur
  subject: 'histoire',
  level: '6e',
  // ...
}
```

- **Parc Astérix** est actuellement en mode test (`test: true` dans `app/data.js`, curseur Test activé dans le panneau) : il n'apparaît plus dans l'espace élèves tant que le professeur ne désactive pas son curseur Test.
- L'activité en test est rangée uniquement dans le dossier **Test** de sa matière (elle ne compte ni dans « Toutes les classes », ni dans 6e/5e/4e/3e, ni dans l'espace élèves). La fiche projet du panneau porte le badge **Test · invisible élèves**.
- Côté élèves, elle est absente du portail `eleves/` (cartes de niveau, compteurs, liens `#/6e`, `#/5e`, `#/3e`) et le lien `#/ouvrir/<id>` renvoie vers l'espace élèves tant que le visiteur n'est pas authentifié comme professeur. Ses QR codes restent disponibles dans le panneau pour que le professeur teste l'activité sur un appareil déverrouillé.
- Pour **publier** l'activité, il suffit de désactiver son curseur **Test** dans **Espace élèves** (ou, si aucun réglage n'est publié, de retirer `test: true` dans `app/data.js`) : elle réapparaît dans son niveau et dans l'espace élèves.
- Convention : toute nouvelle activité en cours de création est ajoutée avec `test: true` (onglet Test) jusqu'à sa validation.

## Projet invité : Mystère en Égypte

La bibliothèque accueille aussi des **projets interactifs** réalisés en dehors de Kléo.

« **Mystère en Égypte** » est une enquête pour une classe de 6e : le professeur Désiré a disparu, les élèves remontent sa piste du Caire à Gizeh, lisent les documents, résolvent les énigmes et répondent sur une copie papier. 5 actes, 30 questions, environ 1 heure.

- **Fiche** : structure de l'enquête, niveau, durée, crédits.
- **Lancer l'enquête** : ouvre le jeu autonome, optimisé iPad paysage.
- **Tableau de bord prof** : suivi des élèves, feuille de questions et corrigé.

Le jeu reste hébergé séparément : [yhglasalle.github.io/mystere-en-egypte](https://yhglasalle.github.io/mystere-en-egypte/).

## Projet invité : Le monde des cités grecques

« **Le monde des cités grecques** » est un jeu de piste pour une classe de 6e : M. Bérard, le proviseur, disparaît à Patras. Les élèves suivent sa trace jusqu'à Delphes, Athènes et le cap Sounion, lisent les documents, résolvent les énigmes et valident leurs réponses dans l'application. 6 actes, 19 questions, environ 1 heure.

- **Fiche** : structure de l'enquête, niveau, durée, crédits.
- **Lancer l'enquête** : ouvre l'activité autonome, optimisée iPad paysage, avec photos et cartes réelles.
- **Dossier professeur** : corrigé, déroulé et fiche élève imprimable. Le carnet de l'élève imprime la copie avec les réponses.

L'activité reste hébergée séparément : [yhglasalle.github.io/enquete-cites-grecques](https://yhglasalle.github.io/enquete-cites-grecques/).

## Habiter les littoraux (6e, géographie)

Un carnet interactif qui reprend le cours de 6eC 2026-2027 **sans changer les questions** : le port de Busan, l’île Maurice, puis les littoraux du monde. Les documents sont placés **avant** les questions. Les textes du manuel sont retapés pour être lisibles, les chiffres clés et le vocabulaire sont remis en page, et les cartes/photographies s’ouvrent dans une visionneuse avec zoom et mode **page entière**. Les réponses s’enregistrent sur l’appareil, le schéma de l’article est proposé sous forme de carte à compléter, et le carnet peut être imprimé ou exporté en JSON.

- **Dans Clio** : carte « Habiter les littoraux », matière Géographie, niveau 6e.
- **Expérience** : `projects/habiter-littoraux/`.
- **Pour les élèves** : visible dans l’espace élèves de 6e si le professeur la laisse visible.

## Parc Astérix : deux activités et un débat (3e, géographie)

Une séance de 1 h 30 sur les **espaces productifs de services** : 30 minutes d'activités en parallèle, 30 minutes de correction, 30 minutes de débat.

- **Activité A — Le projet d’agrandissement** (`projects/parc-asterix/a.html`) : étude de dossier en 30 minutes. Quatre documents courts actualisés (essor 2016-2026 avec 2,95 M de visiteurs en 2025 et 2,93 M sur l’exercice 2025-2026, plan 2025-2030 : zone Égypte 2026, extension grecque et hôtel L’Odyssée 2027, Londinium 2028 ; contraintes environnementales et territoriales ; acteurs et arguments), sept questions de compréhension, trois ateliers d’analyse (repérer les contraintes, situer les acteurs, confronter les critiques aux réponses du projet), un bilan, un avis argumenté et une **tâche complexe « Présenter le Parc Astérix »** (démarche type manuel : mission de conseil, choix du format — rapport écrit, exposé oral ou courte vidéo —, démarche conseillée en 3 étapes et ressources). **Aucune correction, aucun indice ni piste n’est affiché aux élèves** : ce sera noté, les élèves répondent puis envoient leur copie au professeur. Illustrations `illu-plan-2030.svg`, `illu-territoire.svg` et `illu-londinium.svg`.
- **Activité B — Enquête sur le territoire** (`projects/parc-asterix/b.html`) : **vraie carte interactive Leaflet** avec tuiles OpenStreetMap France embarquées (zones z10 et z11, le nom « Parc Astérix » est masqué dans une tuile), zoom, déplacement, **placement libre** : l'élève pose chaque repère exactement où il clique, même si c'est faux, et peut le déplacer autant de fois qu'il veut ; aucun indice ni correction immédiate ne sont affichés, les flux se débloquent dès que les 5 repères sont posés. Graphiques actualisés (visiteurs 2016-2025-2026, emplois 420 permanents / 2 500 saisonniers, jours d'ouverture 208 → 217 → objectif 270), calculs, classement argumenté des causes, associations acteurs-rôles libres (sans correction immédiate), conclusion, puis la même **tâche complexe « Présenter le Parc Astérix »**. **Tous les champs sont enregistrés automatiquement** (y compris à la fermeture de l'onglet) : l'élève retrouve son travail en rouvrant la page.
- **Onglet Débat inclus dans A et B, un seul sujet commun** (`projects/parc-asterix/debat.html`) : six rôles (directeur du parc, maire de Plailly, agriculteur voisin, militant environnemental, salarié saisonnier, visiteur francilien) avec documents et chiffres actualisés 2025-2026, minuteur de préparation de 5 minutes, vote de la classe sur « Faut-il continuer à agrandir le parc ? ». L'onglet est présent sur les pages A et B, **verrouillé par défaut** : le professeur l'ouvre et le reverrouille en direct depuis **Clio > Panneau > Espace élèves** (bloc « Débat — Faut-il continuer à agrandir le parc ? »). **Quand il est verrouillé, cliquer sur l'onglet ne quitte pas l'activité** ; si un élève arrive malgré tout sur `debat.html` verrouillé, un bouton « Revenir à mon activité » le ramène à l'activité d'origine (A ou B). Le verrou passe par deux canaux redondants : MQTT retenu `kleo/parc-asterix/debat-gate/v1` et PubNub en HTTPS (`clio_hgemc_parc_asterix_debat_gate_v2_7f3c9a`), pour fonctionner même si les WebSockets sont bloqués.
- **Copies des élèves et correction** : les pages A, B et Débat demandent le prénom de l'élève (mémorisé sur l'appareil, modifiable dans la barre du bas) et affichent une **barre élève** avec le bouton **« Envoyer mon travail au professeur »** (statut : envoi, envoyé, en attente, hors ligne). Les réponses sont synchronisées automatiquement en cours d'activité, **chiffrées** (AES-GCM + RSA-OAEP) sur `clio/parc-asterix/reponses/v1/r/<appareil>/<activité>` et publiées en message MQTT retenu sur 4 serveurs, avec secours HTTPS PubNub à la publication et à la réception (historique inclus). **Les copies arrivent dans l'onglet Correction de Clio (`#/correction`), avec la même interface que les autres activités** : chaque activité (Parc Astérix A, B, Débat) est listée comme les autres, rangée par code de session (créé dans le Panneau, le lien et les QR le transmettent ; à défaut la copie est rangée dans la session `DIRECT`). On y retrouve la liste des copies, le barème sur 40 et la note sur 20, les notes proposées, l'export CSV et la sauvegarde locale des copies — comme pour l'enquête sur les régimes. **La correction automatique propose une note pour chaque question** (QCM, contraintes, acteurs, critiques, carte, calculs, classement, associations, bilan, avis, conclusion, débat, tâche complexe) : le professeur vérifie, ajuste si besoin puis valide avec OK ; les notes sont enregistrées localement et publiées en MQTT retenu. La clé privée du professeur est chiffrée par le code professeur et conservée (localement et en message retenu), ce qui permet de retrouver et déchiffrer les copies même après fermeture du navigateur ou changement d'appareil. Aucun bouton d'impression / export PDF n'est présent sur les pages élèves. `projects/parc-asterix/reponses.html` redirige vers l'onglet Correction (l'ancien tableau séparé n'est plus utilisé). La correction détaillée reste réservée au professeur (`prof.html`) ; les élèves n'y ont pas accès. **Sauvegarde automatique** : chaque modification (QCM, ateliers, carte, calculs, classement, associations, textes, rôle, notes, vote, tâche complexe) est enregistrée immédiatement dans le navigateur, et de nouveau à la fermeture de l'onglet.
- **Espace professeur** (`projects/parc-asterix/prof.html`) : déroulement minuté 30 + 30 + 30, corrigés détaillés des activités A et B, conduite du débat, sources et précautions d'analyse. **Tableau de débat** (`tableau.html`) : minuteur des quatre phases, code de vote et QR, compteurs manuels, résultat projeté. **Fiches rôles** (`roles.html`) : version imprimable.
- **Panneau professeur de Clio** : la fiche Parc Astérix affiche **exactement deux QR codes élèves** (Activité A, Activité B), chacun ouvrant son activité avec l'onglet Débat inclus et verrouillé par défaut, avec « QR en grand », copie du lien et ouverture directe, en plus du QR du parcours complet, du bloc « code de session » (code, QR, lien, nouveau code) et des ressources professeur (copies dans Correction, dossier, tableau de débat, fiches rôles). Les QR passent par le lien de classe `#/ouvrir/proj_asterix~a|b`, donc le verrou de classe et la fermeture de l'expérience s'appliquent. L'espace élèves propose aussi les deux accès directs (A, B) sous la carte Parc Astérix. **Chaque activité a un lien unique** : la page A ne contient aucun lien vers B (et inversement) ; chacune n'affiche que sa propre étiquette et l'onglet Débat verrouillé. L'entête du parcours complet (`index.html`) utilise l'illustration `illustration-parc.svg`.
- **Sources** : étude de cas du manuel (2016, p. 238-239) ; Parc Astérix, chiffres clés 2026 et communiqués 2025-2026 (L’Odyssée, « En 2027, la Grèce en grand ! », Londinium) ; La Provence, 6 décembre 2026 (2,93 M de visiteurs sur l’exercice 2025-2026, 15 % de visiteurs étrangers) ; Compagnie des Alpes ; fond de carte OpenStreetMap France (décembre 2026, © OpenStreetMap contributors). Aucune donnée chiffrée n’est inventée ; les arguments des acteurs sont reformulés à partir du dossier et les flux de la carte sont des hypothèses pédagogiques.

## Espace élèves

Un portail séparé, sans compte, pour que les élèves retrouvent les expériences publiées par le professeur.

- **Accueil** : `eleves/` — trois cartes de niveau.
- **Liens uniques** : `eleves/#/6e`, `eleves/#/5e`, `eleves/#/3e`.
- **Panneau professeur** : dans `#/prof`, section **Espace élèves**. On y copie le lien d’un niveau, on affiche son QR, on ouvre ou ferme le lien, et on rend chaque expérience **visible** ou **masquée**. Les activités marquées `test: true` n’y figurent jamais.
- **Publication** : l’état est publié sur le broker MQTT déjà utilisé par Clio (topic `kleo/live/7d3f9a1c/students/v1`), en message retenu. Les élèves le reçoivent en quelques secondes.
- **Sécurité** : c’est un verrou de classe, pas une protection forte. Les liens directs d’une expérience restent techniquement accessibles ; le panneau permet aussi de fermer l’expérience elle-même.

L’espace élèves fonctionne même si le broker est momentanément injoignable : il retombe alors sur l’état local par défaut (tout ouvert, tout visible).

## Nouveautés (décembre 2026)

- **Un lien par niveau, vraiment séparé** : le lien `eleves/#/6e` n’affiche que la 6e, `#/3e` que la 3e, etc. Plus de menu pour passer d’un niveau à l’autre depuis un lien de classe.
- **Les documents avant les questions** dans le carnet *Habiter les littoraux*, avec textes retapés, chiffres clés et vocabulaire remis en page.
- **Zoom et page entière** sur les cartes et photographies.
- **Fermer une expérience** dans Clio la retire aussi de l’espace élèves ; **rouvrir** la remet à disposition.
- **Liens de niveau** : ouvrir ou fermer chaque lien depuis **Clio > Panneau > Espace élèves**, avec copie du lien et QR.
- **Onglet Test dans la bibliothèque** : une activité en cours de création (`test: true` dans `app/data.js`) se range dans le dossier **Test** de sa matière et n’apparaît jamais dans l’espace élèves.
- **Parc Astérix — rentrée 2026** : bouton « Envoyer mon travail au professeur » dans une barre élève en bas des activités, plus aucun bouton PDF élève, carte B à placement libre, activité A sans lien vers B, illustration dans l’entête du parcours complet et ouverture du débat déplacée dans **Espace élèves** (avec secours HTTPS PubNub).
- **Parc Astérix — décembre 2026** : copies intégrées à l'onglet **Correction** avec la même interface que les autres activités et correction automatique proposée pour chaque question ; textes et chiffres actualisés 2025-2026 (Londinium 2028, L'Odyssée 2027, extension grecque 2027, zone Égypte 2026) ; tâche complexe « Présenter le Parc Astérix » inspirée de la démarche du manuel ; retour garanti depuis l'onglet Débat verrouillé.

## Pour les élèves

Chaque classe reçoit un lien unique. L’élève ouvre ce lien, voit uniquement les expériences que le professeur a laissées ouvertes pour son niveau, puis clique sur « Ouvrir l’expérience ». Le carnet se remplit et s’enregistre sur l’appareil ; les documents se lisent sur place et se zooment. Si le lien est fermé, un écran explicatif s’affiche.

## Utiliser Kléo

1. **Créer** une séance : titre, matière, niveau, durée, structure, quiz initial.
2. **Ouvrir l'éditeur** et choisir une page dans le plan.
3. **Modifier** le contenu dans le panneau de droite (ou le tiroir « Éditer » sur iPad).
4. **Ajouter une page** : frise, carte, cartes, document, quiz, dépôt, synthèse.
5. **Aperçu** : jouer la séance, répondre au quiz, voir le score.
6. **Partager** : copier le lien ou télécharger le fichier `.json`.

Les **projets interactifs** se trouvent dans la bibliothèque, sous « Projets interactifs » : ouvrir la fiche pour voir la structure, puis lancer l'enquête.

Pour la classe : ouvrir **Panneau**, entrer le code professeur, publier la séance et faire scanner le QR. Le même panneau ouvre ou ferme l'accès au site.

Raccourcis : `←` `→` dans le mode séance, `Échap` pour fermer, `Ctrl/⌘ + S` pour enregistrer, `Ctrl/⌘ + K` pour la recherche.

## En local

Aucune installation :

```bash
npx serve app
```

Puis ouvrir l'URL affichée. Le dossier `app/` fonctionne aussi en double-cliquant sur `index.html`.

## Structure

```
app/                    application v2 (aucune dépendance)
  data.js               modèle, contenu de démonstration, stockage
  slides.js             rendu des pages
  editor.js             formulaires et constructeur de quiz
  app.js                bibliothèque, éditeur, mode séance, partage
  styles.css            design system et pages
  v2.css                édition, tiroirs, formulaires
  projects.css          projets invités et structures de séance
  access.css            écran d'accès, panneau et QR
  live.js               porte de classe, MQTT, publication de séance, QR, espace élèves
  students-admin.css    panneau « Espace élèves » (liens par niveau, visibilité)
  vendor/               mqtt.min.js, qrcode.min.js
  projects/             visuels des projets
  projects/habiter-littoraux/  carnet de 6e (Busan, île Maurice, carte du monde)
  projects/parc-asterix/  activités A, B, débat, dossier professeur, tableau de vote
  eleves/               portail élèves (liens 6e, 5e, 3e)
  assets/europe.svg     fond de carte (Natural Earth, domaine public)
mockup/                 maquette v1 conservée pour référence
docs/
  RECHERCHE-genially.md analyse du site de référence
  PRODUIT.md            spécification, pipeline IA, roadmap
  previews/             captures des versions
```

## Déploiement

La version en ligne est publiée depuis la branche **`gh-pages`**, qui contient le dossier `app/`. Après une modification :

```bash
git subtree split --prefix app -b gh-pages-deploy
git push origin gh-pages-deploy:gh-pages --force
git branch -D gh-pages-deploy
```

## Limites assumées de la v2

- **Tout est local** : les séances vivent dans le navigateur de l'appareil. Pas encore de compte ni de synchronisation.
- **Pas encore d'IA** : les documents sont joints à la séance, mais Kléo ne les analyse pas. La trame est un point de départ à compléter.
- **Lien de partage** : la séance entière est encodée dans l'URL. Elle peut être longue ; pour un partage fiable, préférer le fichier `.json`.
- **Classe et QR** : le verrou et les séances publiées passent par un broker MQTT public (`broker.emqx.io`). Internet est nécessaire ; ce n'est pas une sécurité forte.
- **Dépôt de devoir simulé** : l'élève peut choisir un fichier, rien n'est envoyé à un serveur.
- **Pas d'export PDF/SCORM** pour l'instant.

## Prochaines étapes

1. Backend (comptes, stockage, synchronisation) et vrai partage par identifiant court.
2. Import PDF/DOCX et extraction de texte, puis structuration assistée (LLM → plan JSON).
3. Verrou et publication côté serveur (le MQTT public devient un vrai backend).
4. Dépôt de copies côté élève et suivi des résultats.
5. Export PDF/SCORM, mode présentation en direct.
6. Tests en classe sur iPad et audit d'accessibilité complet.

## Licence

Projet privé — tous droits réservés.
