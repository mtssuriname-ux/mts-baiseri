import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const assets = await readdir(new URL('assets/', dist));
const files = ['/index.html', '/manifest.webmanifest', ...assets.filter(name => !name.startsWith('photoRecognition-')).sort().map(name => '/assets/' + name)];
for (const name of (await readdir(new URL('icons/', dist))).sort()) files.push('/icons/' + name);
const hash = createHash('sha256');
for (const file of files) hash.update(await readFile(new URL(file.slice(1), dist)));
const path = new URL('push-worker.js', dist);
const worker = await readFile(path, 'utf8');
await writeFile(path, `self.BAISERI_SHELL = ${JSON.stringify({ version: hash.digest('hex').slice(0, 20), files })};\n${worker}`);
