export const sellerModules = {
  customers: { label: 'Klanten', description: 'Je eigen klantenlijst beheren.' },
  inventory: { label: 'Voorraad & kassa', description: 'Eén voorraad en prijs voor de kassa en webshop, met afhaalbestellingen.' },
  orders: { label: 'Online bestellingen', description: 'Bestellingen voor je winkel beheren.' },
} as const;

export type SellerModule = keyof typeof sellerModules;
export type ModuleStatus = 'pending' | 'reviewed' | 'approved' | 'declined';
export type ModuleRequests = Partial<Record<SellerModule, ModuleStatus>>;
export type ModuleEvent = 'requested' | 'viewed' | 'approved' | 'declined';
export const moduleStatusLabels: Record<ModuleStatus, string> = {
  pending: 'Aanvraag in behandeling', reviewed: 'Aanvraag bekeken',
  approved: 'Toegang toegekend', declined: 'Aanvraag afgewezen',
};
export const moduleEventLabels: Record<ModuleEvent, string> = {
  requested: 'Nieuwe moduleaanvraag', viewed: 'Moduleaanvraag bekeken',
  approved: 'Moduleaanvraag goedgekeurd', declined: 'Moduleaanvraag afgewezen',
};

export function isSellerModule(value: unknown): value is SellerModule {
  return typeof value === 'string' && Object.hasOwn(sellerModules, value);
}
