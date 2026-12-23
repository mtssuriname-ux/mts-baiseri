export const rafflePath = '/kerstloting';
export const raffleCode = 'kerst-2026';
export const raffleTimeZone = 'America/Paramaribo';
export const rafflePrizes = ['SRD 500', 'Belkaart van SRD 50', 'Belkaart van SRD 50', 'Belkaart van SRD 50',
  'Belkaart van SRD 50', 'Belkaart van SRD 50'] as const;

export type RaffleStatus = 'draft' | 'scheduled' | 'open' | 'closed' | 'frozen' | 'drawn' | 'published';
export type RafflePosition = {
  count: number;
  business: boolean;
  avatar: boolean;
  cover: boolean;
  reason: 'product' | 'blocked' | 'excluded' | 'existing' | 'consent' | 'verification' | 'images' | 'logo_review' | 'qualified';
  ticketCodes?: string[];
  result?: string | null;
};
export type PublicAward = { slot: number; ticket: string };
export type RaffleView = {
  status: RaffleStatus;
  terms?: string;
  version?: string;
  position?: RafflePosition;
  awards?: PublicAward[];
  pendingNotice?: { slot: number };
  mediaReady?: boolean;
};
export type RaffleEntry = {
  id: string; count: number; business: boolean; reason: RafflePosition['reason'];
  listing: string | null; avatar: boolean; cover: boolean;
};
export type RaffleAward = PublicAward & { stage: string; contactedAt: string | null };
export type RaffleAdminView = {
  status: RaffleStatus;
  approved: boolean;
  canDraw: boolean;
  canPublish: boolean;
  admin: boolean;
  stats: { participants: number; private: number; business: number; tickets: number; exceptions: number };
  entries: RaffleEntry[];
  more: boolean;
  awards: RaffleAward[];
  audit: { action: string; reason: string; at: string }[];
  reserveCount: number;
};
export type RaffleCommand =
  | { op: 'review'; id: string; review: 'exclude' | 'restore' | 'verify' | 'approve-logo' | 'revoke-logo'; reason: string }
  | { op: 'reconcile'; after?: string }
  | { op: 'freeze' | 'draw' | 'publish'; confirm: string }
  | { op: 'contacted' | 'accepted' | 'issued' | 'received' | 'promote'; slot: number; reason: string }
  | { op: 'accept'; version: string }
  | { op: 'read-notice' };
