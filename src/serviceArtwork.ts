const illustrations: Record<string, string> = {
  'Reparatie en onderhoud': 'repair',
  'ICT en digitaal': 'digital',
  'Huis en tuin': 'home',
  'Vervoer': 'transport',
  'Lessen en coaching': 'lessons',
  'Overig': 'other',
};

export const serviceArtwork = (subcategory: string) => '/icons/service-' + (Object.hasOwn(illustrations, subcategory) ? illustrations[subcategory] : 'other') + '.svg';
