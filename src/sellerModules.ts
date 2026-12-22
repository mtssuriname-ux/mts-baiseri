export const sellerModules = {
  customers: { label: 'Klanten', description: 'Je eigen klantenlijst beheren.' },
  inventory: { label: 'Voorraad & kassa', description: 'Voorraad bijhouden en verkopen aan de balie.' },
  orders: { label: 'Online bestellingen', description: 'Bestellingen voor je winkel beheren.' },
} as const;

export type SellerModule = keyof typeof sellerModules;
export type ModuleRequests = Partial<Record<SellerModule, 'pending' | 'reviewed'>>;

export function isSellerModule(value: unknown): value is SellerModule {
  return typeof value === 'string' && Object.hasOwn(sellerModules, value);
}
