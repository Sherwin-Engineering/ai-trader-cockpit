#!/usr/bin/env node
// Voorbeeldserver: bedient de voorkant en speelt de voorbeelddata af over dezelfde adressen als de echte verzamelaar.
// Bedoeld om op een eigen machine te kijken en te testen. Dit is NIET de verzamelaar: hij leest geen kamers,
// geen Kuma en geen rekeningen, alleen de bestanden in web/voorbeeld. Luistert alleen op 127.0.0.1.
//
//   node hulp/voorbeeldserver.mjs [poort]      (standaard 8059)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maakNaspeler } from '../web/js/naspelen.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const SOORT = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};
const VEILIG = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
};

const lees = (naam) => JSON.parse(fs.readFileSync(path.join(WEB, 'voorbeeld', naam), 'utf8'));

export function maakServer() {
  const naspeler = maakNaspeler(lees('snapshot.json'), lees('stroom.json'));
  const begin = Date.now();
  const kijkers = new Set();
  let volgnummer = 0;

  const stuur = (res, soort, data) => res.write(`id: ${++volgnummer}\nevent: ${soort}\ndata: ${JSON.stringify(data)}\n\n`);
  const klok = setInterval(() => {
    for (const b of naspeler.vooruit((Date.now() - begin) / 1000)) for (const res of kijkers) stuur(res, b.soort, b.data);
  }, 1000);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const antwoord = (status, soort, inhoud) => { res.writeHead(status, { ...VEILIG, 'Content-Type': soort }); res.end(inhoud); };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...VEILIG, Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Alleen kijken: deze server kent alleen GET.\n');
    }
    if (url.pathname === '/api/v1/snapshot') {
      naspeler.vooruit((Date.now() - begin) / 1000);
      return antwoord(200, SOORT['.json'], JSON.stringify(naspeler.momentopname()));
    }
    if (url.pathname === '/api/v1/stream') {
      res.writeHead(200, { ...VEILIG, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      naspeler.vooruit((Date.now() - begin) / 1000);
      stuur(res, 'snapshot', naspeler.momentopname());
      kijkers.add(res);
      req.on('close', () => kijkers.delete(res));
      return undefined;
    }
    const verslag = url.pathname.match(/^\/api\/v1\/kamers\/([a-z0-9-]+)\/beurten\/([A-Za-z0-9_.-]+)$/);
    if (verslag) {
      const bestand = path.join(WEB, 'voorbeeld', 'beurten', verslag[1], `${verslag[2]}.json`);
      if (!fs.existsSync(bestand)) return antwoord(404, SOORT['.json'], JSON.stringify({ fout: 'Van deze beurt is geen verslag beschikbaar.' }));
      return antwoord(200, SOORT['.json'], fs.readFileSync(bestand));
    }
    if (url.pathname.startsWith('/api/')) return antwoord(404, SOORT['.json'], JSON.stringify({ fout: 'Onbekend adres.' }));

    // De voorkant zelf: alleen bestanden binnen web/.
    const gevraagd = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    const bestand = path.join(WEB, gevraagd || 'index.html');
    if (!bestand.startsWith(WEB + path.sep) || !fs.existsSync(bestand) || !fs.statSync(bestand).isFile()) {
      return antwoord(404, SOORT['.txt'], 'Niet gevonden.\n');
    }
    return antwoord(200, SOORT[path.extname(bestand)] ?? 'application/octet-stream', fs.readFileSync(bestand));
  });
  server.on('close', () => { clearInterval(klok); for (const res of kijkers) res.end(); });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const poort = Number(process.argv[2] ?? process.env.POORT ?? 8059);
  maakServer().listen(poort, '127.0.0.1', () => {
    console.log(`Voorbeeldserver (voorbeelddata, niet live): http://127.0.0.1:${poort}/`);
  });
}
