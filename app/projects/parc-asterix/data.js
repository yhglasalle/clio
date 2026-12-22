/* ============================================================
   Parc Astérix — données partagées (activités, débat, professeur)
   Tous les chiffres proviennent du manuel (2016) et des données
   2023-2025 fournies. Les arguments des acteurs sont reformulés à
   partir de ces données : ce ne sont pas des citations réelles.
   ============================================================ */
(function () {
  'use strict';

  const keyQuestion = "Comment expliquer l'essor de ce parc d'attractions touristique ?";

  const sources = {
    manuel: "Manuel d’histoire-géographie, éd. 2016, étude de cas « Le parc Astérix, un espace touristique dynamique », p. 238-239.",
    localisation: "Étude de cas du manuel (2016) ; localisation du parc à Plailly (Oise).",
    bilan2025: "Parc Astérix, bilan de fréquentation 2025 (données 2025).",
    bilan2024: "Parc Astérix, fréquentation 2024 (donnée 2024).",
    plan: "Compagnie des Alpes / Parc Astérix, plan d’investissement 2025-2030 (données 2025).",
    attractions: "Parc Astérix, communication 2025 (Cétautomatix : ouverture le 18 août 2025 ; meilleure nouveauté européenne 2025) ; données 2023 pour Toutatis et 2024 pour la Tour de Numérobis."
  };

  const roles = [
    {
      id: 'directeur',
      name: 'Directeur du parc',
      short: 'Faire grandir le parc sans le mettre en danger',
      initials: 'D',
      stance: 'Plutôt POUR, avec des conditions',
      tone: 'terracotta',
      doc: "Je dirige le Parc Astérix. En 2025, nous avons accueilli 2,95 millions de visiteurs : un record, et le 2e parc le plus visité de France. Pour continuer à grandir, la Compagnie des Alpes investit 250 millions d’euros d’ici 2030 : nouvelle zone Égypte, hôtel L’Odyssée, zone couverte Londinium. Nous voulons ouvrir 270 jours par an au lieu de 208 et augmenter notre capacité de 20 %, dont deux tiers en intérieur pour moins dépendre de la météo. Sans nouveautés, les visiteurs partent. Je propose d’agrandir, en limitant l’artificialisation et en développant les transports.",
      figures: [
        { value: '2,95 M', label: 'de visiteurs en 2025 (record)' },
        { value: '250 M€', label: 'd’investissement d’ici 2030' },
        { value: '270 jours', label: 'd’ouverture visés, contre 208 en 2025' }
      ],
      source: 'Parc Astérix et Compagnie des Alpes, données 2025.'
    },
    {
      id: 'maire',
      name: 'Maire de Plailly',
      short: 'Accueillir le parc, limiter les nuisances',
      initials: 'M',
      stance: 'POUR si la croissance reste maîtrisée',
      tone: 'blue',
      doc: "Plailly accueille le Parc Astérix sur 170 hectares. Le parc fait travailler des habitants : 430 permanents et 2 500 saisonniers, et il fait vivre les commerces voisins. Mais la croissance a un coût : saturation de l’accès à l’A1, circulation, bruit et pression sur les terres agricoles. Les recettes du tourisme ne peuvent pas tout financer : l’État et la région doivent aider pour les transports. Je suis favorable à l’agrandissement si les nuisances sont réduites et si les habitants en profitent d’abord.",
      figures: [
        { value: '170 hectares', label: 'occupés par le parc à Plailly' },
        { value: '430 permanents', label: 'et 2 500 saisonniers environ' },
        { value: '2,95 M', label: 'de visiteurs en 2025' }
      ],
      source: 'Manuel 2016 ; Parc Astérix, données 2025.'
    },
    {
      id: 'saisonnier',
      name: 'Employé saisonnier',
      short: 'Plus de travail, mais de meilleures conditions',
      initials: 'S',
      stance: 'POUR, si les contrats deviennent plus stables',
      tone: 'gold',
      doc: "Je travaille au parc pendant les vacances et les saisons événementielles : Halloween, Noël, l’été. Nous sommes environ 2 500 saisonniers aux côtés de 430 permanents. Ces emplois font vivre des jeunes et des familles de l’Oise, mais les contrats sont courts et les horaires irréguliers. Si le parc ouvre 270 jours par an au lieu de 208, il y aura plus de travail. Il faudra aussi plus de stabilité : contrats plus longs, formation et bonnes conditions de travail. Je veux bien agrandir le parc, pas au prix de la précarité.",
      figures: [
        { value: '2 500', label: 'saisonniers environ' },
        { value: '430', label: 'salariés permanents' },
        { value: '208 jours', label: 'd’ouverture en 2025 (objectif : 270)' }
      ],
      source: 'Parc Astérix, données 2025.'
    },
    {
      id: 'agriculteur',
      name: 'Agriculteur voisin',
      short: 'Protéger les terres agricoles',
      initials: 'A',
      stance: 'Plutôt CONTRE l’extension',
      tone: 'olive',
      doc: "Mon exploitation est voisine du parc, à Plailly. Le parc occupe 170 hectares de campagne périurbaine : des terres ont été bétonnées pour les attractions, les parkings et les hôtels. Les terres agricoles deviennent rares et chères, et je subis le bruit et la circulation. Les 2,95 millions de visiteurs ne font pas vivre mon exploitation : je ne vends pas mes produits au parc. Avant d’agrandir, il faut protéger les terres agricoles et associer les agriculteurs aux décisions. Je ne suis pas contre le tourisme, mais pas sur les meilleures terres.",
      figures: [
        { value: '170 hectares', label: 'de campagne périurbaine occupés' },
        { value: '2,95 M', label: 'de visiteurs en 2025' },
        { value: '208 jours', label: 'd’ouverture en 2025' }
      ],
      source: 'Manuel 2016 ; Parc Astérix, données 2025.'
    },
    {
      id: 'visiteur',
      name: 'Visiteur francilien',
      short: 'Des nouveautés, des prix accessibles',
      initials: 'V',
      stance: 'POUR, si les prix restent accessibles',
      tone: 'plum',
      doc: "J’habite en Île-de-France, à moins d’une heure du parc par l’autoroute A1. Nous sommes près de 10 millions d’habitants dans la région : une immense clientèle de proximité. J’aime les nouveautés : Cétautomatix en 2025, Toutatis en 2023, la Tour de Numérobis en 2024. Mais les journées sont chères et les files d’attente longues ; quand il pleut, une partie du parc reste dehors. Si le parc agrandit sa capacité de 20 % et couvre davantage d’attractions, je viendrai plus souvent, et hors saison. À condition que les prix restent accessibles.",
      figures: [
        { value: '10 M', label: 'de Franciliens à proximité (ordre de grandeur)' },
        { value: '2,95 M', label: 'de visiteurs en 2025' },
        { value: '250 M€', label: 'd’investissement d’ici 2030' }
      ],
      source: 'Manuel 2016 (ordre de grandeur) ; Parc Astérix, données 2025.'
    },
    {
      id: 'militant',
      name: 'Militant environnemental',
      short: 'Agrandir sans artificialiser davantage',
      initials: 'É',
      stance: 'Plutôt CONTRE l’extension',
      tone: 'forest',
      doc: "Le parc occupe 170 hectares de campagne périurbaine et veut gagner 20 % de capacité d’ici 2030, dont deux tiers en intérieur. Je ne nie pas les emplois, mais il faut compter les coûts : sols artificialisés, circulation sur l’A1, énergie et déchets. Avec 2,95 millions de visiteurs, chaque été de canicule ou de pluie montre la fragilité d’un modèle qui dépend du temps. Construire toujours plus ne réglera pas le problème. Je demande de protéger les terres agricoles et de reporter les déplacements sur le train et les navettes avant toute nouvelle extension.",
      figures: [
        { value: '170 hectares', label: 'de campagne périurbaine occupés' },
        { value: '+20 %', label: 'de capacité annoncés d’ici 2030' },
        { value: '250 M€', label: 'd’investissement d’ici 2030' }
      ],
      source: 'Manuel 2016 ; Compagnie des Alpes / Parc Astérix, données 2025.'
    }
  ];

  window.ParcData = { keyQuestion, sources, roles };
})();
