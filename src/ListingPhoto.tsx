import { type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { usePhotoViewer } from './PhotoViewer';

type Carousel = { index: number; total: number; move: (direction: -1 | 1) => void };

export function ListingPhoto({ src, title, carousel, favorite, illustration }: {
  src: string; title: string; carousel?: Carousel; favorite?: ReactNode; illustration?: boolean;
}) {
  const { open, viewer } = usePhotoViewer();
  return <div className="listing-media">
    <div className="listing-hero">
      {illustration ? <img className="listing-image" src={src} alt="Illustratie van de dienstencategorie" draggable={false} /> : <button className="listing-photo-open" type="button" aria-label="Foto vergroten"
        onClick={event => open(src, `Foto van ${title}`, event.currentTarget)}>
        <img className="listing-image" src={src} alt={title} draggable={false} />
        <span className="photo-expand" aria-hidden><Maximize2 /></span>
      </button>}
      {favorite}
    </div>
    {carousel && <div className="listing-carousel-nav" aria-label="Bladeren door zoekresultaten">
      <button className="secondary" type="button" aria-label="Vorige advertentie" disabled={carousel.index === 0}
        onClick={() => carousel.move(-1)}><ChevronLeft aria-hidden /></button>
      <span aria-live="polite">{carousel.index + 1} van {carousel.total}</span>
      <button className="secondary" type="button" aria-label="Volgende advertentie" disabled={carousel.index + 1 === carousel.total}
        onClick={() => carousel.move(1)}><ChevronRight aria-hidden /></button>
    </div>}
    {viewer}

  </div>;
}
