import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { pathToFileURL } from 'node:url';
import { districts, payments } from '../src/catalog.ts';

export const batch = 'discovery-v1';

const products = [
  [100, 'Elektronica', 'Telefoons', 'Smartphone', 'smartphone', 3100],
  [100, 'Elektronica', 'Computers', 'Laptop', 'laptop', 4700],
  [75, 'Voertuigen en onderdelen', 'Auto’s', 'Compacte sedan', 'sedan', 176000],
  [75, 'Voertuigen en onderdelen', 'Velgen', 'Lichtmetalen velg', 'wheel', 2400],
  [75, 'Wonen', 'Meubels', 'Driezitsbank', 'sofa', 4500],
  [75, 'Wonen', 'Meubels', 'Eettafel met stoelen', 'table', 3200],
  [75, 'Kleding en mode', 'Heren', 'Donkerblauwe jeans', 'jeans', 330],
  [75, 'Kleding en mode', 'Schoenen', 'Witte sportschoenen', 'shoes', 590],
  [50, 'Gereedschap', 'Elektrisch gereedschap', 'Accuboormachine', 'drill', 1250],
  [50, 'Gereedschap', 'Handgereedschap', 'Gereedschapskist met gereedschap', 'toolbox', 610],
  [50, 'Baby en kind', 'Babyartikelen', 'Inklapbare kinderwagen', 'stroller', 1700],
  [50, 'Baby en kind', 'Speelgoed', 'Houten stapelringen', 'rings', 175],
  [50, 'Sport en recreatie', 'Sportartikelen', 'Mountainbike', 'bicycle', 2250],
  [50, 'Sport en recreatie', 'Fitness', 'Set van twee dumbbells', 'dumbbells', 490],
  [25, 'Overig', '', 'Harde reiskoffer', 'suitcase', 790],
  [25, 'Overig', '', 'Groene bureaulamp', 'lamp', 300],
];
const titleDetails = {
  smartphone: ['64 GB', '128 GB', '256 GB', 'met hoesje', 'met oplader'],
  laptop: ['8 GB geheugen', '16 GB geheugen', 'met SSD', 'met oplader', '14 inch'],
  sedan: ['automaat', 'met airco', 'met onderhoudsboekje', 'met reservesleutel', 'zuinig model'],
  wheel: ['15 inch', '16 inch', '17 inch', 'met naafdop', 'met band'],
  sofa: ['met losse kussens', 'met wasbare hoezen', 'in beige stof', 'met houten poten', 'met brede armleuningen'],
  table: ['voor vier personen', 'massief hout', 'voor een kleine keuken', 'met afneembare poten', 'met houten stoelen'],
  jeans: ['maat 30', 'maat 32', 'maat 34', 'maat 36', 'maat 38'],
  shoes: ['maat 37', 'maat 38', 'maat 39', 'maat 40', 'maat 41'],
  drill: ['met accu', 'met twee accu’s', 'met lader', 'met koffer', 'met bitset'],
  toolbox: ['met schroevendraaiers', 'met dopsleutels', 'met combinatietang', 'met steeksleutels', 'met handgereedschap'],
  stroller: ['met zonnekap', 'met boodschappenmand', 'met regenhoes', 'lichtgewicht model', 'met verstelbare rugleuning'],
  rings: ['in pastelkleuren', 'met zes ringen', 'met zeven ringen', 'met houten voet', 'in regenboogkleuren'],
  bicycle: ['26 inch', '27,5 inch', 'met versnellingen', 'met schijfremmen', 'met voorvering'],
  dumbbells: ['2 kg per stuk', '3 kg per stuk', '4 kg per stuk', '5 kg per stuk', 'met rubberen grip'],
  suitcase: ['met vier wielen', '55 cm', '65 cm', 'met cijferslot', 'met uitschuifbaar handvat'],
  lamp: ['met verstelbare kap', 'met schakelaar', 'met LED-lamp', 'met metalen voet', 'met lange kabel'],
};

export function fixtureRows(ownerId, now = Date.now()) {
  return products.flatMap(([count, category, subcategory, product, photo_key, basePrice], productIndex) =>
    Array.from({ length: count }, (_, variant) => {
      const hash = createHash('md5').update(`${batch}:${ownerId}:${photo_key}:${variant}`).digest('hex');
      const used = (variant + productIndex) % 5 !== 0;
      const title = `${product} ${titleDetails[photo_key][variant % 5]}`;
      const district = districts[(Math.floor(variant / 5) + productIndex) % districts.length];
      const payment = payments[(variant + productIndex) % payments.length];
      const price = Math.max(25, Math.round((basePrice * (0.76 + ((variant * 7 + productIndex) % 24) / 30)) / 5) * 5);
      const description = `${title}. ${used ? 'Gebruikt en goed onderhouden. Je kunt het eerst bekijken.' : 'Nieuw en ongebruikt.'} Ophalen in ${district}. Betalen via ${payment.toLowerCase()}.`;
      const created_at = new Date(now - (variant * products.length + productIndex) * 37 * 60_000).toISOString();
      return { id: hash, batch, owner_id: ownerId, title, category, subcategory, price, district,
        condition: used ? 'Gebruikt' : 'Nieuw', payment, negotiable: variant % 4 === 0, description, photo_key, created_at };
    }),
  );
}

const fixtureColumns = 'batch, id, owner_id, title, category, subcategory, price, negotiable, condition, district, payment, description, photo_key, created_at';

export const insertFixtures = `
  INSERT INTO public.discovery_test_listings (${fixtureColumns})
  SELECT ${fixtureColumns} FROM jsonb_populate_recordset(NULL::public.discovery_test_listings, $1::jsonb)
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`;

async function run() {
  const [operation, ownerId] = process.argv.slice(2);
  if (!['seed', 'clear'].includes(operation) || !/^[a-f0-9-]{36}$/i.test(ownerId ?? '') || !process.env.DATABASE_URL) {
    throw new Error('Usage: node scripts/discovery-fixtures.mjs <seed|clear> <account-uuid> with DATABASE_URL set.');
  }
  const sql = neon(process.env.DATABASE_URL);
  const [account] = await sql`SELECT id FROM neon_auth."user" WHERE id = ${ownerId}`;
  if (!account) throw new Error('The account does not exist on this database.');
  if (operation === 'clear') {
    const rows = await sql`DELETE FROM public.discovery_test_listings WHERE owner_id = ${ownerId} AND batch = ${batch} RETURNING id`;
    console.log(`${rows.length} test listings removed.`);
    return;
  }
  const rows = await sql.query(insertFixtures, [JSON.stringify(fixtureRows(ownerId))]);
  console.log(`${rows.length} test listings inserted.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
