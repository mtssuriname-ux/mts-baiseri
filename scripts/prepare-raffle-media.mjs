import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const source = new URL('../promo-assets/kerst/', import.meta.url);
const output = new URL('../public/promo/kerst/', import.meta.url);
const parts = (await readdir(source)).filter(name => /^part-\d{2}$/.test(name)).sort();
const video = Buffer.concat(await Promise.all(parts.map(name => readFile(new URL(name,source)))));
const poster = await readFile(new URL('poster-v3.jpg',output));

for (const [asset, expected] of [
  [video,'dafa7486372cea8ed4fd9862d2e38538e13caa767297e62ae3cdbafa945f450b'],
  [poster,'d7773bfad870e78e6bf50e42bac8d0e368390e44ddf0e2e757e0eedc92017cd9'],
]) {
  if (createHash('sha256').update(asset).digest('hex') !== expected) {
    throw new Error('Het campagnebestand komt niet overeen met de goedgekeurde V3-handoff.');
  }
}
await writeFile(new URL('SukuFeni-Kerstloting-v3.mp4',output),video);
