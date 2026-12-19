import type { PriceMode } from './marketplace';

export const categories: Record<string, readonly string[]> = {
  Elektronica: ['Telefoons', 'Computers', "Tv's", 'Gaming', "Camera's", 'Audio', 'Overig'],
  'Voertuigen en onderdelen': ['Auto’s', 'Motorfietsen', 'Banden', 'Velgen', 'Onderdelen', 'Overig'],
  Wonen: ['Meubels', 'Apparaten', 'Keuken', 'Decoratie', 'Overig'],
  'Kleding en mode': ['Heren', 'Dames', 'Kinderen', 'Schoenen', 'Accessoires', 'Overig'],
  'Baby en kind': ['Babyartikelen', 'Speelgoed', 'Kinderkleding', 'Overig'],
  'Sport en recreatie': ['Sportartikelen', 'Fitness', 'Buiten', 'Overig'],
  Gereedschap: ['Handgereedschap', 'Elektrisch gereedschap', 'Machines', 'Overig'],
  Diensten: ['Reparatie en onderhoud', 'ICT en digitaal', 'Huis en tuin', 'Vervoer', 'Lessen en coaching', 'Overig'],
  Overig: [],
};
export const districts = ['Paramaribo', 'Wanica', 'Para', 'Commewijne', 'Saramacca', 'Coronie', 'Nickerie', 'Marowijne', 'Brokopondo', 'Sipaliwini'];
export const conditions = ['Nieuw', 'Gebruikt'];
export const payments = ['Contant', 'Bankoverschrijving', 'Mope'];

export type ListingStatus = 'active' | 'paused' | 'sold' | 'removed';

export const listingStatusLabels = { active: 'Actief', paused: 'Gepauzeerd', sold: 'Verkocht', removed: 'Verwijderd' };

export type Listing = {
  id: string;
  test?: boolean;
  demo?: boolean;
  deal_state?: 'pending'|'confirmed';
  view_count?: number;
  photo_key?: string;
  status: ListingStatus;
  title: string;
  seller_name?: string | null;
  category: string;
  subcategory: string;
  price: string | null;
  price_mode?: PriceMode;
  has_photo?: boolean;
  negotiable: boolean;
  condition: string;
  district: string;
  payment: string;
  description: string;
  seller_note?: string;
  storefront_category_id?: string | null;
};

export type DiscoverySort = 'recent' | 'popular' | 'deals' | 'personal';
export type DiscoveryFilters = { q: string; district: string; category: string; sort: DiscoverySort };
export const initialDiscovery: DiscoveryFilters = { q: '', district: '', category: '', sort: 'recent' };
export type DiscoveryPage = { items: Listing[]; next: string | null };
export const discoveryPageSize = 24;
