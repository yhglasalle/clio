/* ============================================================
   L'Acropole d'Athènes - contenus de visite
   ============================================================ */
window.AcropoleData = {
  site: {
    title: 'L’Acropole d’Athènes',
    subtitle: 'La colline d’Athéna, cœur de la cité grecque',
    period: 'Ve siècle av. J.-C.',
    intro: 'Sur un rocher de 156 mètres au-dessus d’Athènes, les Grecs ont bâti les temples d’Athéna, déesse protectrice de la cité. Ce sanctuaire est aussi un manifeste politique : il proclame la puissance d’Athènes au temps de sa démocratie.'
  },
  monuments: [
    {
      id: 'parthenon',
      label: 'Le Parthénon',
      theme: 'Temple d’Athéna Parthénos',
      anchor: [5, 18, -3],
      focus: { pos: [16, 17, 14], target: [5, 12.5, -3] },
      short: 'Le grand temple dorique d’Athéna, achevé en 432 av. J.-C.',
      text: 'Commencé en 447 et achevé en 432 av. J.-C., le Parthénon est dédié à Athéna Parthénos, la déesse vierge. Les architectes Ictinos et Callicratès y appliquent des raffinements invisibles à l’œil nu : les colonnes penchent légèrement vers l’intérieur et le sol est presque bombé. Les sculptures de la frise racontent la procession des Panathénées.',
      facts: [
        '8 colonnes en façade, 17 sur les côtés : le nombre d’or y est presque partout.',
        'Marbre du Pentélique, montagne proche d’Athènes.',
        'Sculptures réalisées sous la direction de Phidias.',
        'La partie conservée en Grèce et les marbres « Elgin » posent encore question aujourd’hui.'
      ],
      quiz: {
        q: 'Combien de colonnes voit-on en façade du Parthénon ?',
        options: ['6', '8', '10'],
        answer: 1,
        why: 'Huit colonnes en façade, dix-sept sur les longs côtés : c’est un temple dorique périptère.'
      }
    },
    {
      id: 'propylees',
      label: 'Les Propylées',
      theme: 'L’entrée monumentale',
      anchor: [-11, 16, 9],
      focus: { pos: [-24, 15, 22], target: [-11, 11, 9] },
      short: 'La porte solennelle qui ouvre le sanctuaire.',
      text: 'Les Propylées (437-432 av. J.-C.), dessinées par Mnisiclès, sont l’entrée de l’Acropole. On y monte par une rampe : la montée elle-même fait partie du spectacle. Les colonnes doriques encadrent un passage à plusieurs portes, avec des ailes de chaque côté. C’est par ici que passait la procession des Panathénées.',
      facts: [
        'Architecte : Mnisiclès, ami et collaborateur de Périclès.',
        'Construites après le Parthénon, elles deviennent la porte du sanctuaire.',
        'La Pinacothèque, aile gauche, exposait des tableaux peints.'
      ],
      quiz: {
        q: 'À quoi servent les Propylées ?',
        options: ['À abriter un marché', 'À entrer dans le sanctuaire', 'À loger les chevaux'],
        answer: 1,
        why: 'C’est la porte monumentale de l’Acropole, sur le chemin de la procession.'
      }
    },
    {
      id: 'erechtheion',
      label: 'L’Érechthéion',
      theme: 'Le temple des origines',
      anchor: [12, 16, 8],
      focus: { pos: [26, 15, 19], target: [12, 11, 8] },
      short: 'Un temple étonnant, avec des jeunes filles pour colonnes.',
      text: 'L’Érechthéion (421-406 av. J.-C.) rassemble plusieurs cultes : Athéna Polias, Poséidon et Érechthée, héros mythique d’Athènes. Son plan est irrégulier car il doit s’adapter aux lieux sacrés du rocher. Sa célèbre terrasse des Caryatides repose sur six statues de jeunes femmes, à la place des colonnes classiques.',
      facts: [
        'Les Caryatides soutiennent le toit d’une terrasse du temple.',
        'L’olivier sacré d’Athéna se trouve juste à côté.',
        'Le temple est bâti à l’emplacement de la trace du trident de Poséidon.'
      ],
      quiz: {
        q: 'Qu’est-ce qu’une caryatide ?',
        options: ['Une statue de femme qui sert de colonne', 'Un prêtre d’Athéna', 'Un couloir secret'],
        answer: 0,
        why: 'Les caryatides sont des figures féminines sculptées qui remplacent les colonnes.'
      }
    },
    {
      id: 'athena',
      label: 'Athéna Promachos',
      theme: 'La déesse en bronze',
      anchor: [-1, 19, 11],
      focus: { pos: [-6, 18, 28], target: [-1, 13, 11] },
      short: 'La grande statue d’Athéna qui accueille les visiteurs.',
      text: 'La statue colossale d’Athéna Promachos (« celle qui combat en avant-garde ») était l’œuvre de Phidias. Haute de près de 9 mètres, elle tendait sa lance et son bouclier. Sa pointe dorée brillait pour les marins au large : la déesse veillait sur Athènes et sur son port, le Pirée.',
      facts: [
        'Sculpteur : Phidias, aussi responsable des sculptures du Parthénon.',
        'Bronze, donc aujourd’hui disparue : seul le socle reste en place.',
        'Promachos signifie « qui combat au premier rang ».'
      ],
      quiz: {
        q: 'Que faisait la statue d’Athéna Promachos ?',
        options: ['Elle servait de phare aux marins', 'Elle portait l’eau du puits', 'Elle gardait le trésor'],
        answer: 0,
        why: 'Sa lance dorée était visible de loin, jusqu’au Pirée : un repère brillant pour les navigateurs.'
      }
    },
    {
      id: 'nike',
      label: 'Athéna Nikè',
      theme: 'La victoire',
      anchor: [-15, 14, 13],
      focus: { pos: [-25, 12, 22], target: [-15, 11, 13] },
      short: 'Le petit temple de la déesse de la victoire.',
      text: 'Sur un bastion qui domine l’entrée, le temple d’Athéna Nikè (427-424 av. J.-C.) est un bijou ionique, minuscule face au Parthénon. Athéna y est honorée comme déesse de la Victoire. Les Athéniens y venaient au début des Panathénées, avant de traverser les Propylées.',
      facts: [
        'Ordre ionique : colonnes fines et chapiteaux décorés.',
        'Le bastion offre le meilleur point de vue sur la ville moderne.',
        'Nikè (la victoire) donne son nom à de nombreux lieux, comme la station de métro Nike à Paris.'
      ],
      quiz: {
        q: 'Que signifie « Nikè » ?',
        options: ['La sagesse', 'La victoire', 'La mer'],
        answer: 1,
        why: 'Nikè est la personnification de la victoire ; Athéna Nikè est la déesse victorieuse.'
      }
    },
    {
      id: 'democratie',
      label: 'L’Acropole et la démocratie',
      theme: 'Un sanctuaire politique',
      anchor: [-6, 24, -12],
      focus: { pos: [-10, 30, 34], target: [0, 10, 0] },
      short: 'Pourquoi la démocratie finance-t-elle des temples ?',
      text: 'Au Ve siècle av. J.-C., Athènes invente la démocratie : les citoyens votent à l’assemblée. Périclès lance pourtant un immense chantier sur l’Acropole, financé en partie par l’argent de la ligue de Délos. Les temples disent la gloire d’Athènes autant que la piété envers Athéna. Ils rappellent que la culture et le pouvoir politique sont liés.',
      facts: [
        'Le trésor de la ligue de Délos est transféré à Athènes en 454.',
        'Périclès défend les grands travaux devant l’assemblée du peuple.',
        'Seuls les citoyens mâles participent : la démocratie est très limitée.',
        'Le théâtre de Dionysos, au pied du rocher, accueille tragédies et comédies.'
      ],
      quiz: {
        q: 'Qui décide des grands travaux à Athènes au Ve siècle ?',
        options: ['Un roi unique', 'L’assemblée des citoyens', 'Les prêtres de Delphes'],
        answer: 1,
        why: 'L’assemblée (ekklêsia) vote les décisions, même si seuls les citoyens mâles y siègent.'
      }
    }
  ]
,
  eras: {
    classique: { img: 'docs/epoque-classique.jpg', alt: 'Restitution de l’Acropole au Ve siècle av. J.-C. (Leo von Klenze, 1846)' },
    romaine: { img: 'docs/epoque-classique.jpg', alt: 'L’Acropole à l’époque romaine', note: 'L’Odéon d’Hérode Atticus est construit au pied du rocher en 161 apr. J.-C. Les monuments sont entretenus.' },
    '1687-avant': { img: 'docs/epoque-propylees.jpg', alt: 'Les Propylées et le Parthénon', note: 'Avant le siège de 1687 : le Parthénon sert de mosquée et de poudrière.' },
    '1687-apres': { img: 'docs/epoque-propylees.jpg', alt: 'Les ruines après 1687', note: 'Le 26 septembre 1687, une bombe vénitienne fait exploser la poudrière du Parthénon.' },
    aujourdhui: { img: 'docs/epoque-aujourdhui.jpg', alt: 'L’Acropole aujourd’hui' }
  },
  scenes: {
    classique: {
      img: 'docs/epoque-classique.jpg',
      alt: 'Restitution de l’Acropole au Ve siècle av. J.-C. par Leo von Klenze',
      points: [
        { id: 'parthenon', x: 62.5, y: 33, label: 'Le Parthénon' },
        { id: 'propylees', x: 43.5, y: 40, label: 'Les Propylées' },
        { id: 'athena', x: 40.7, y: 30, label: 'Athéna Promachos' },
        { id: 'nike', x: 33.5, y: 41, label: 'Athéna Nikè' },
        { id: 'erechtheion', x: 52, y: 39.5, label: 'L’Érechthéion' },
        { id: 'democratie', x: 50, y: 86, label: 'La procession' },
        { id: 'odeon', x: 88, y: 80, label: 'L’Odéon' }
      ]
    },
    aujourdhui: {
      img: 'docs/epoque-aujourdhui.jpg',
      alt: 'L’Acropole aujourd’hui, vue depuis Athènes',
      points: [
        { id: 'parthenon', x: 46, y: 6, label: 'Le Parthénon' },
        { id: 'propylees', x: 46, y: 26, label: 'Les Propylées' },
        { id: 'erechtheion', x: 62, y: 30, label: 'L’Érechthéion' },
        { id: 'nike', x: 66, y: 35, label: 'Athéna Nikè' },
        { id: 'democratie', x: 40, y: 62, label: 'Le rocher' }
      ]
    },
    propylees: {
      img: 'docs/epoque-propylees.jpg',
      alt: 'Les Propylées et le Parthénon',
      points: [
        { id: 'propylees', x: 38, y: 50, label: 'Les Propylées' },
        { id: 'parthenon', x: 50, y: 12, label: 'Le Parthénon' },
        { id: 'nike', x: 68, y: 70, label: 'Athéna Nikè' },
        { id: 'athena', x: 60, y: 73, label: 'Athéna Promachos' }
      ]
    }
  }
};