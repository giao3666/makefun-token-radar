// Token launch radar entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot, ranks every protocol that records no token by
// an implied launch value calibrated on the snapshot's own traded
// protocols, and writes the board, the dashboard data and the dossier the
// judge reads. The model lives in lib/model.ts, the farm plans in
// lib/farm.ts; this file is only the input/output contract:
//
//   /input/snapshot.json  ->  /output/board.json   (the ranked board)
//                             /output/data.js      (the same board for the page)
//                             /output/dashboard/   (copied from this repo)
//                             /output/screenshots/ (copied from this repo)
//                             /output/dossier.json (written by vendor/makefun-board.ts)
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildBoard, parseSnapshot } from './lib/model.ts';
import { farmSteps } from './lib/farm.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', process.env.MAKEFUN_INPUT_DIR ?? '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildBoard(snapshot, farmSteps);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: board refused by local gate check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true, mode: 0o755 });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: radar.rows })}\n`, { mode: 0o644 });
writeFileSync(join(out, 'data.js'), `window.RADAR = ${JSON.stringify(radar)};\n`, { mode: 0o644 });

/** Copies one directory's regular files, skipping dotfiles; returns the names copied. */
function copyDirectory(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true, mode: 0o755 });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyDirectory(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyDirectory(join(here, 'screenshots'), join(out, 'screenshots'));
if (!dashboardFiles.includes('index.html')) {
  process.stderr.write('token radar: dashboard/index.html is missing\n');
  process.exit(1);
}
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} images, needs the board, a detail view and a filtered view\n`);
  process.exit(1);
}

// The dossier is written last: the scorer rebuilds it from /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES }), { mode: 0o644 });

process.stdout.write(
  `token radar: ${radar.scanned} protocols scanned, ${radar.pre_token} record no token and pass the product filter, ${radar.watchlist_size} on the watchlist\n` +
    `token radar: wrote board.json (${radar.rows.length} rows), data.js, dashboard (${dashboardFiles.length} files), screenshots (${shots.length}) and dossier.json to ${out}\n`,
);
