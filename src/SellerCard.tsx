import type { ReactNode } from 'react';
import { CheckCircle2, MapPin, Plus, Star, UserRound } from 'lucide-react';

export type SellerSummary = {
  seller_name: string | null;
  seller_district?: string | null;
  sold_count?: number;
  plus_count?: number;
  rating_average?: number | null;
  rating_count?: number;
};

export function SellerCard({ seller, actions }: { seller: SellerSummary; actions?: ReactNode }) {
  return <article className="seller-card" aria-label="Verkoper">
    <div className="seller-card-identity">
      <span className="seller-card-avatar"><UserRound aria-hidden /></span>
      <div>
        <h3>{seller.seller_name || 'Verkoper'}</h3>
        {seller.seller_district && <p><MapPin aria-hidden />{seller.seller_district}</p>}
      </div>
    </div>
    {(seller.sold_count !== undefined || seller.plus_count !== undefined) && <div className="seller-card-stats">
      {seller.sold_count !== undefined && <span><CheckCircle2 aria-hidden /> <b>{seller.sold_count}</b> {seller.sold_count===1?'bevestigde verkoop':'bevestigde verkopen'}</span>}
      {(seller.sold_count ?? 0) > 0 && <span className="seller-sales-badge">
        {(seller.sold_count ?? 0) >= 5 ? '5+ verkopen' : 'Deal bevestigd'}
      </span>}
      {seller.rating_count !== undefined && <span><Star aria-hidden />
        {seller.rating_average == null ? 'Nog geen beoordelingen' :
          `${seller.rating_average.toLocaleString('nl-SR')} / 5 (${seller.rating_count})`}
      </span>}
      {seller.plus_count !== undefined && <span title="Aantal gebruikers dat deze verkoper heeft opgeslagen">
        <Plus aria-hidden /> <b>{seller.plus_count}</b> {seller.plus_count === 1 ? 'plusje' : 'plusjes'}
      </span>}
    </div>}
    {actions && <div className="seller-card-actions">{actions}</div>}
  </article>;
}
