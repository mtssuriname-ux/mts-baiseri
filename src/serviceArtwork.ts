import { serviceCategoryGroup } from './catalog.js';

const illustrations: Record<string, string> = {
  'Reparatie en onderhoud': 'repair',
  'ICT en digitaal': 'digital',
  'Huis en tuin': 'home',
  'Vervoer': 'transport',
  'Lessen en coaching': 'lessons',
  'Overig': 'other',
};

export function serviceArtwork(subcategory: string) {
  const artwork = serviceCategoryGroup(subcategory)?.artwork ??
    (Object.hasOwn(illustrations, subcategory) ? illustrations[subcategory] : 'other');
  return `/icons/service-${artwork}.svg`;
}
