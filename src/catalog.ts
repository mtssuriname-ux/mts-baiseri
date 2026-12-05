export const categories: Record<string, readonly string[]> = {
  Elektronica: ['Telefoons', 'Computers', "Tv's", 'Gaming', "Camera's", 'Audio', 'Overig'],
  'Voertuigen en onderdelen': ['Auto’s', 'Motorfietsen', 'Banden', 'Velgen', 'Onderdelen', 'Overig'],
  Wonen: ['Meubels', 'Apparaten', 'Keuken', 'Decoratie', 'Overig'],
  'Kleding en mode': ['Heren', 'Dames', 'Kinderen', 'Schoenen', 'Accessoires', 'Overig'],
  'Baby en kind': ['Babyartikelen', 'Speelgoed', 'Kinderkleding', 'Overig'],
  'Sport en recreatie': ['Sportartikelen', 'Fitness', 'Buiten', 'Overig'],
  Gereedschap: ['Handgereedschap', 'Elektrisch gereedschap', 'Machines', 'Overig'],
  Overig: [],
};
export const districts = ['Paramaribo', 'Wanica', 'Para', 'Commewijne', 'Saramacca', 'Coronie', 'Nickerie', 'Marowijne', 'Brokopondo', 'Sipaliwini'];
export const conditions = ['Nieuw', 'Gebruikt'];
export const payments = ['Contant', 'Bankoverschrijving', 'Mope'];

export type ListingStatus = 'active' | 'paused' | 'sold' | 'removed';

export const listingStatusLabels = { active: 'Actief', paused: 'Gepauzeerd', sold: 'Verkocht', removed: 'Verwijderd' };

export type Listing = {
  id: string;
  status: ListingStatus;
  title: string;
  seller_name?: string | null;
  category: string;
  subcategory: string;
  price: string;
  negotiable: boolean;
  condition: string;
  district: string;
  payment: string;
  description: string;
};
