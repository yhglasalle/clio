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

## Parc Astérix : une activité unique et une exposition des faits (3e, géographie)

Une séance sur les **espaces productifs de services** à partir du Parc Astérix : une seule activité (environ 40 minutes), suivie d'une **exposition des faits** (environ 30 minutes). Les anciennes activités A et B ont été fusionnées ; `b.html` et l'ancien hub redirigent vers `a.html`.

- **Activité unique — Le Parc Astérix, un espace touristique dynamique** (`projects/parc-asterix/a.html`) : dossier documentaire actualisé 2016-2026 (essor, plan 2025-2030 : zone Égypte 2026, Grèce agrandie et hôtel L'Odyssée 2027, Londinium 2028 ; contraintes environnementales et territoriales, dont le conflit d’usage autour des terres agricoles ; acteurs et arguments), atelier d'analyse (contraintes ; acteurs et rôles repris de l'exercice 4 de l'ancienne activité B ; critiques et réponses du projet), **enquête de chiffres** avec les graphiques (visiteurs, emplois, jours d'ouverture) et le classement argumenté des causes, **sans exercice de calcul**, bilan d'enquête et **un seul rapport écrit** (fusion de l'avis argumenté et de l'ancienne tâche complexe : la seule production demandée, le petit oral venant ensuite). Aucune correction, aucun indice ni piste n'est affiché aux élèves ; les réponses sont enregistrées automatiquement et envoyées au professeur. Illustrations `illu-plan-2030.svg`, `illu-territoire.svg` et `illu-londinium.svg`.
- **Onglet Exposition des faits** (`projects/parc-asterix/debat.html`) : ce n'est plus un débat avec vote, mais une **exposition des faits**. Six rôles (directeur du parc, maire de Plailly, employé saisonnier, agriculteur voisin, visiteur francilien, militant environnemental), chacun avec un document, une liste de faits et trois chiffres. Le professeur tire au sort un élève par groupe ; les élèves désignés viennent exposer les faits et arguments de leur rôle. L'onglet est présent dans l'activité, **verrouillé par défaut** : le professeur l'ouvre et le reverrouille dans **Clio > Panneau > Espace élèves** (bloc « Exposition des faits »). Le verrou passe par MQTT retenu et PubNub HTTPS. Un élève qui arrive sur `debat.html` verrouillé peut revenir à l'activité. Les fiches rôles imprimables sont dans `roles.html`, le tableau professeur (minuteur des phases et rôles) dans `tableau.html`.
- **Copies des élèves et correction** : envoi par la barre « Envoyer mon travail au professeur », transport chiffré AES-GCM + RSA-OAEP sur MQTT retenu (4 serveurs) et PubNub HTTPS (temps réel + historique). Les copies arrivent dans l'**onglet Correction de Clio** (`#/correction`), avec la même interface que les autres activités : liste par activité et code de session (créé dans le Panneau, transmis par les liens/QR ; sinon session `DIRECT`), barème sur 40 et note sur 20, **correction automatique proposée pour chaque question** (QCM, contraintes, associations, critiques, classement, bilan, rapport écrit, rôle et fiche de préparation de l'exposition), validation par OK, notes proposées, export CSV et sauvegarde locale. La clé privée du professeur, chiffrée par le code professeur, est conservée localement et en message retenu pour retrouver les copies après fermeture ou changement d'appareil. `reponses.html` redirige vers l'onglet Correction. Le corrigé détaillé est réservé au professeur dans `prof.html`.
- **Panneau professeur de Clio** : la fiche Parc Astérix affiche **un seul QR code / lien élève** (l'activité unique), le bloc « code de session » (code, QR, lien, nouveau code) et les ressources professeur (copies dans Correction, dossier professeur, tableau de l'exposition, fiches rôles). L'activité reste en mode test par défaut : elle n'apparaît dans l'espace élèves que lorsque le professeur désactive le curseur Test.
- **Modifier tous les textes** : l'activité, l'exposition, les fiches rôles, le tableau et le dossier professeur utilisent l'éditeur de textes de Clio (`clio-edit.js`, projet `proj_asterix`). Le bouton **« Textes de l'activité »** du Panneau ouvre l'activité en mode édition (`?clioedit=1`) ; une fois connecté, un crayon apparaît aussi sur les autres pages du parc, et le dossier professeur propose les liens directs « Modifier les textes : Activité / Exposition / Fiches rôles / Tableau / Dossier professeur ». Les textes modifiés sont enregistrés sur l'appareil et publiés en direct (message MQTT retenu `clio/edit/v1/proj_asterix`) pour tous les élèves, y compris les textes dynamiques (rôles, critiques, associations, graphiques).
- **Envoyer les copies corrigées aux élèves** : dans l'onglet Correction, chaque copie Parc Astérix (activité ou exposition) dispose d'un bloc « Envoyer la copie corrigée à l'élève » avec un message facultatif. L'envoi publie la copie corrigée (note /20, total /40, réponses, corrigés, points par question, message du professeur) sur un topic MQTT retenu propre à l'appareil de l'élève (`clio/parc-asterix/correction/v1/copies/<appareil>/<activité>`) et en secours sur PubNub HTTPS. Côté élève, un bouton « Voir ma copie corrigée » apparaît dans la barre du bas (même après rechargement) et ouvre le détail de la correction.
- **Sources** : étude de cas du manuel (2016, p. 238-239) ; Parc Astérix, chiffres clés 2026 et communiqués 2025-2026 (L'Odyssée, « En 2027, la Grèce en grand ! », Londinium) ; La Provence, 6 décembre 2026 (2,93 M de visiteurs sur l'exercice 2025-2026, 15 % de visiteurs étrangers) ; Compagnie des Alpes. Aucune donnée chiffrée n'est inventée ; les arguments des acteurs sont reformulés à partir du dossier.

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

- **Parc Astérix — fusion décembre 2026** : activité A et B réunies en un seul document ; enquête de chiffres sans calculs ; rapport écrit unique ; l’onglet Débat devient une exposition des faits avec rôles tirés au sort.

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
