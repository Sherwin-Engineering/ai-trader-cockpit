// Gedeelde hulp voor de tests: de voorbeelddata en het schema van schijf.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORTEL = join(dirname(fileURLToPath(import.meta.url)), '..');
export const WEB = join(WORTEL, 'web');
export const json = (...pad) => JSON.parse(readFileSync(join(WORTEL, ...pad), 'utf8'));
export const schema = json('web', 'contract', 'cockpit-v1.schema.json');
export const momentopname = () => json('web', 'voorbeeld', 'snapshot.json');
export const stroom = () => json('web', 'voorbeeld', 'stroom.json');

/** Alle bestanden onder een map, als paden vanaf de wortel. */
export function bestanden(map, uit = []) {
  for (const d of readdirSync(join(WORTEL, map), { withFileTypes: true })) {
    if (d.isDirectory()) bestanden(join(map, d.name), uit);
    else uit.push(join(map, d.name));
  }
  return uit;
}

export const kloon = (x) => structuredClone(x);
/** De context die de afleidingen nodig hebben, op het "nu" van de voorbeelddata. */
export function ctxVan(m, extra = {}) {
  return { nu: Date.parse(m.server_tijd), bronnen: m.bronnen, verbinding: { ok: true, sinds: null }, monitors: m.bovenbalk.kuma.waarden?.monitors ?? null, ...extra };
}
