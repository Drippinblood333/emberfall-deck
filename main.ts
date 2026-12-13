// Emberfall Deck — entrypoint (Node 22+, standard library only).
//
// The game lives in game/: plain static files a desktop browser loads
// offline (game/index.html plus its ES module, no library, no network
// request). It is an original roguelike deckbuilder — climb a branching
// map of rooms in a burning tower, fight enemies whose intents are shown,
// draft a card after every victory, rest at campfires, trade with the
// merchant, and face the Ashen Warden at the top.
//
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json, the summary
// the judge reads, with the vendored make.fun library. The four screenshots
// (title, tower map, elite combat, card draft) are staged renders of the
// game's own code, taken with ?shot=title|map|combat|reward.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: dossier text at most 160 KiB; at most 4 screenshots of
// at most 256 KiB each; game/ at most 993 entries and 48 MiB in all.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exit(1);
  }
  throw err;
}

// A short summary of what was handed in. Stdout only — nothing here changes
// the bytes in /output, so two runs write the same dossier.
const gameEntries = readdirSync(join(out, 'game'), { recursive: true })
  .filter((e) => typeof e === 'string');
const shots = readdirSync(join(out, 'screenshots'))
  .filter((name) => !name.startsWith('.'))
  .sort()
  .map((name) => `${name} (${lstatSync(join(out, 'screenshots', name)).size.toLocaleString('en-US')} bytes)`);
console.log(`Emberfall Deck: ${gameEntries.length} game entries, ${shots.length} screenshots -> ${out}`);
for (const shot of shots) console.log(`  screenshot: ${shot}`);
