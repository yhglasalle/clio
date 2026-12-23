/* ============================================================
   Parc Astérix — données partagées (activités, débat, professeur)
   Chiffres et projets d’après le manuel (2016), les communiqués
   du Parc Astérix / de la Compagnie des Alpes (2025-2026) et
   l’entretien de Delphine Pons à La Provence (6 décembre 2026).
   Les arguments des acteurs sont reformulés : ce ne sont pas des
   citations réelles.
   ============================================================ */
(function () {
  'use strict';

  const keyQuestion = "Comment expliquer l'essor de ce parc d'attractions touristique ?";

  const sources = {
    manuel: "Manuel d’histoire-géographie, éd. 2016, étude de cas « Le parc Astérix, un espace touristique dynamique », p. 238-239.",
    localisation: "Étude de cas du manuel (2016) ; localisation du parc à Plailly (Oise).",
    frequentation: "La Provence, 6 décembre 2026 (entretien avec Delphine Pons, directrice générale) : 2,93 millions de visiteurs sur l’exercice clos le 30 septembre 2026 ; Parc Astérix, chiffres clés 2026 (217 jours d’ouverture, 420 permanents, 2 500 saisonniers, 3 400 employés).",
    plan: "Compagnie des Alpes / Parc Astérix, plan d’investissement 2025-2030 (250 M€) ; communiqués 2025-2026.",
    grece: "Parc Astérix, « En 2027, la Grèce en grand ! », 2 novembre 2026 (extension de 5 000 m², La Flotte de Poséidon, Tournikotis Tournikotas, La Table de Dionysos).",
    odyssee: "Parc Astérix, L’Odyssée Hôtel 4 étoiles : ouverture le 26 mars 2027, 300 chambres et 4 suites ; capacité hôtelière de 450 à 750 chambres.",
    londinium: "Parc Astérix / Compagnie des Alpes, annonces 2025-2026 : Londinium en 2028 à la place des Rues de Paris, zone majoritairement couverte, montagne russe Intamin et dark ride Alterface.",
    attractions: "Parc Astérix, communication 2025 (Cétautomatix : ouverture le 18 août 2025) ; données 2023 pour Toutatis et 2024 pour la Tour de Numérobis."
  };

  const roles = [
    {
      id: 'directeur',
      name: 'Directeur du parc',
      short: 'Faire grandir le parc sans le mettre en danger',
      initials: 'D',
      stance: 'Plutôt POUR, avec des conditions',
      tone: 'terracotta',
      doc: "Je dirige le Parc Astérix. En 2025, nous avons accueilli 2,95 millions de visiteurs, et 2,93 millions sur l’exercice clos en septembre 2026 : un nouveau record, malgré les canicules. La Compagnie des Alpes investit 250 M€ d’ici 2030 : rénovation de la zone Égypte en 2026, agrandissement de la zone grecque et hôtel L’Odyssée (300 chambres) en 2027, puis Londinium en 2028. Nous voulons +20 % de capacité, dont deux tiers en intérieur, 270 jours d’ouverture et 750 chambres. Sans nouveautés, les visiteurs partent : je propose d’agrandir en limitant l’artificialisation et en développant les transports.",
      figures: [
        { value: '2,93 M', label: 'de visiteurs sur l’exercice 2025-2026 (record)' },
        { value: '250 M€', label: 'd’investissement d’ici 2030' },
        { value: '300 chambres', label: 'pour L’Odyssée, 4e hôtel ouvert le 26 mars 2027' }
      ],
      source: 'La Provence, 6 décembre 2026 ; Parc Astérix et Compagnie des Alpes, données 2025-2026.'
    },
    {
      id: 'maire',
      name: 'Maire de Plailly',
      short: 'Accueillir le parc, limiter les nuisances',
      initials: 'M',
      stance: 'POUR si la croissance reste maîtrisée',
      tone: 'blue',
      doc: "Plailly accueille le Parc Astérix sur 170 hectares. Le parc revendique 3 400 employés, dont 420 permanents et 2 500 saisonniers, et il fait vivre les commerces voisins. Mais la croissance a un coût : saturation de l’accès à l’A1, circulation, bruit et pression sur les terres agricoles, alors que l’extension grecque s’étend sur 5 000 m². Environ 15 % des visiteurs viennent désormais de l’étranger. Je suis favorable aux projets si les nuisances sont réduites et si les habitants en profitent d’abord.",
      figures: [
        { value: '170 hectares', label: 'occupés par le parc à Plailly' },
        { value: '3 400 employés', label: 'dont 420 permanents et 2 500 saisonniers' },
        { value: '15 %', label: 'de visiteurs venus de l’étranger' }
      ],
      source: 'Parc Astérix, chiffres clés 2026 ; La Provence, 6 décembre 2026.'
    },
    {
      id: 'saisonnier',
      name: 'Employé saisonnier',
      short: 'Plus de travail, mais de meilleures conditions',
      initials: 'S',
      stance: 'POUR, si les contrats deviennent plus stables',
      tone: 'gold',
      doc: "Je travaille au parc pendant les vacances et les saisons événementielles : Halloween, Noël, l’été. Nous sommes environ 2 500 saisonniers aux côtés de 420 permanents. Ces emplois font vivre des jeunes et des familles de l’Oise, mais les contrats sont courts et les horaires irréguliers. En 2026, le parc a ouvert 217 jours et vise 270 jours par an ; l’hôtel L’Odyssée (300 chambres) en 2027 et Londinium en 2028 devraient créer plus d’activité toute l’année. Je veux bien ces projets, mais avec des contrats plus longs et une vraie formation.",
      figures: [
        { value: '2 500', label: 'saisonniers environ' },
        { value: '420', label: 'salariés permanents' },
        { value: '217 jours', label: 'd’ouverture en 2026 (objectif : 270)' }
      ],
      source: 'Parc Astérix, chiffres clés 2026.'
    },
    {
      id: 'agriculteur',
      name: 'Agriculteur voisin',
      short: 'Protéger les terres agricoles',
      initials: 'A',
      stance: 'Plutôt CONTRE l’extension',
      tone: 'olive',
      doc: "Mon exploitation est voisine du parc, à Plailly. Le parc occupe 170 hectares de campagne périurbaine : des terres ont été bétonnées pour les attractions, les parkings et les hôtels. L’extension de la zone grecque doit prendre 5 000 m² de plus, même si Londinium remplace les Rues de Paris. Les terres agricoles deviennent rares et chères, et je subis le bruit et la circulation. Les 2,93 millions de visiteurs ne font pas vivre mon exploitation. Avant d’agrandir, il faut protéger les terres agricoles et associer les agriculteurs aux décisions.",
      figures: [
        { value: '170 hectares', label: 'de campagne périurbaine occupés' },
        { value: '5 000 m²', label: 'pour l’extension de la zone grecque' },
        { value: '2,93 M', label: 'de visiteurs sur l’exercice 2025-2026' }
      ],
      source: 'Parc Astérix, communication du 2 novembre 2026 ; La Provence, 6 décembre 2026 ; manuel 2016.'
    },
    {
      id: 'visiteur',
      name: 'Visiteur francilien',
      short: 'Des nouveautés, des prix accessibles',
      initials: 'V',
      stance: 'POUR, si les prix restent accessibles',
      tone: 'plum',
      doc: "J’habite en Île-de-France, à moins d’une heure du parc par l’autoroute A1. Nous sommes près de 10 millions d’habitants dans la région, et 15 % des visiteurs du parc viennent maintenant de l’étranger. J’aime les nouveautés : Cétautomatix en 2025, la zone Égypte transformée en 2026, la Grèce agrandie en 2027, l’hôtel L’Odyssée et Londinium en 2028. Mais les journées sont chères et les files d’attente longues ; quand il pleut ou qu’il fait très chaud, une partie du parc reste dehors. Si le parc couvre davantage d’attractions, je viendrai plus souvent, à condition que les prix restent accessibles.",
      figures: [
        { value: '10 M', label: 'de Franciliens à proximité (ordre de grandeur)' },
        { value: '15 %', label: 'de visiteurs étrangers' },
        { value: '2027-2028', label: 'Grèce agrandie, L’Odyssée puis Londinium' }
      ],
      source: 'La Provence, 6 décembre 2026 ; Parc Astérix, bilans 2025-2026.'
    },
    {
      id: 'militant',
      name: 'Militant environnemental',
      short: 'Agrandir sans artificialiser davantage',
      initials: 'É',
      stance: 'Plutôt CONTRE l’extension',
      tone: 'forest',
      doc: "Le parc occupe 170 hectares de campagne périurbaine et veut gagner 20 % de capacité d’ici 2030, dont deux tiers en intérieur. Je ne nie pas les emplois, mais il faut compter les coûts : sols artificialisés, circulation sur l’A1, énergie et déchets. Les trois canicules de 2026 ont montré la fragilité d’un modèle qui dépend du temps. Londinium réutilise l’emplacement des Rues de Paris, c’est un progrès, mais l’extension grecque consomme 5 000 m² de plus. Je demande de protéger les terres agricoles et de reporter les déplacements sur le train et les navettes avant toute nouvelle extension.",
      figures: [
        { value: '170 hectares', label: 'de campagne périurbaine occupés' },
        { value: '5 000 m²', label: 'pour l’extension grecque de 2027' },
        { value: '+20 %', label: 'de capacité annoncés d’ici 2030' }
      ],
      source: 'Parc Astérix, communication du 2 novembre 2026 ; La Provence, 6 décembre 2026 ; Compagnie des Alpes, données 2025-2026.'
    }
  ];

  window.ParcData = { keyQuestion, sources, roles };
})();
