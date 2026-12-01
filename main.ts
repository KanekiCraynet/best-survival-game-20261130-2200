// Emberfall Vale — make.fun entry point (Node 22, standard library only).
// Copies game/ and screenshots/ from beside this file into the output
// directory, then writes dossier.json through the vendored library.
import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648;
const SCREENSHOT_MAX_BYTES = 262144;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const SCREENSHOT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// Walk dir/game and dir/screenshots the way buildDossier does and list
// every problem found, one line per problem, each naming the path and the
// cap it breaks. An empty list means nothing here looks wrong (buildDossier
// may still refuse for a reason this walk cannot see).
function dossierRefusals(dir: string): string[] {
  const reasons: string[] = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');

  // ---- game/ ----
  let gameStat = null;
  try {
    gameStat = lstatSync(gameDir);
  } catch {
    gameStat = null;
  }
  if (!gameStat || !gameStat.isDirectory()) {
    reasons.push('game/ is missing or not a directory (a readable game directory is required)');
  } else {
    let entries = 0;
    let totalBytes = 0;
    const largest: Array<{ path: string; size: number }> = [];
    let indexSeen = false;
    let indexIsDir = false;
    let indexSize = 0;
    let rootListed = false;
    const stack: string[] = [gameDir];
    while (stack.length > 0) {
      const current = stack.pop()!;
      let names: string[];
      try {
        names = readdirSync(current);
      } catch {
        const shown = current === gameDir ? 'game/' : `game/${current.slice(gameDir.length + 1)}`;
        reasons.push(`${shown}: cannot be read (directory listing failed)`);
        continue;
      }
      if (current === gameDir) rootListed = true;
      for (const name of names) {
        const full = join(current, name);
        const rel = full.slice(gameDir.length + 1);
        const shown = `game/${rel}`;
        let st;
        try {
          st = lstatSync(full);
        } catch {
          reasons.push(`${shown}: cannot be read`);
          continue;
        }
        entries += 1;
        const pathBytes = Buffer.byteLength(rel, 'utf8');
        if (pathBytes > GAME_PATH_MAX_BYTES) {
          reasons.push(`${shown}: path is ${pathBytes} bytes, over the ${GAME_PATH_MAX_BYTES}-byte game path cap`);
        }
        if (st.isDirectory()) {
          stack.push(full);
          if (rel === 'index.html') {
            indexSeen = true;
            indexIsDir = true;
          }
        } else if (st.isFile()) {
          totalBytes += st.size;
          largest.push({ path: shown, size: st.size });
          if (rel === 'index.html') {
            indexSeen = true;
            indexSize = st.size;
          }
        } else {
          reasons.push(`${shown}: not a regular file or directory (symlinks and special entries are not allowed)`);
        }
      }
    }
    if (rootListed) {
      if (entries > GAME_MAX_FILES) {
        reasons.push(`game/: ${entries} entries, over the ${GAME_MAX_FILES}-entry game cap`);
      }
      if (totalBytes > GAME_MAX_BYTES) {
        largest.sort((a, b) => b.size - a.size);
        const top = largest.slice(0, 3).map((f) => `${f.path} (${f.size} bytes)`).join(', ');
        reasons.push(`game/: ${totalBytes} bytes of files, over the ${GAME_MAX_BYTES}-byte game cap (largest: ${top})`);
      }
      if (!indexSeen) {
        reasons.push('game/index.html: is missing (an index.html file is required)');
      } else if (indexIsDir) {
        reasons.push('game/index.html: is a directory, not a file');
      } else if (indexSize > INDEX_HTML_MAX_BYTES) {
        reasons.push(`game/index.html: ${indexSize} bytes, over the ${INDEX_HTML_MAX_BYTES}-byte index.html cap`);
      }
    }
  }

  // ---- screenshots/ ----
  let shotsStat = null;
  try {
    shotsStat = lstatSync(shotsDir);
  } catch {
    shotsStat = null;
  }
  if (!shotsStat || !shotsStat.isDirectory()) {
    reasons.push('screenshots/ is missing or not a directory (a readable screenshots directory is required)');
  } else {
    let names: string[] | null = null;
    try {
      names = readdirSync(shotsDir);
    } catch {
      reasons.push('screenshots/: cannot be read (directory listing failed)');
    }
    if (names !== null) {
      const files: string[] = [];
      for (const name of names.sort()) {
        if (name.startsWith('.')) continue;
        const full = join(shotsDir, name);
        let st;
        try {
          st = lstatSync(full);
        } catch {
          reasons.push(`screenshots/${name}: cannot be read`);
          continue;
        }
        if (st.isDirectory()) continue;
        files.push(name);
      }
      if (files.length === 0) {
        reasons.push('screenshots/: no screenshot files found (at least 1 screenshot is required)');
      }
      if (files.length > DOSSIER_MAX_IMAGES) {
        reasons.push(`screenshots/: ${files.length} files, over the ${DOSSIER_MAX_IMAGES}-screenshot cap`);
      }
      for (const name of files) {
        const full = join(shotsDir, name);
        if (!SCREENSHOT_NAME.test(name)) {
          reasons.push(`screenshots/${name}: name must be 1-128 characters of letters, digits, '.', '_' or '-', not starting with '.' or '-'`);
        }
        let st;
        try {
          st = lstatSync(full);
        } catch {
          continue;
        }
        if (st.size > SCREENSHOT_MAX_BYTES) {
          reasons.push(`screenshots/${name}: ${st.size} bytes, over the ${SCREENSHOT_MAX_BYTES}-byte per-screenshot cap`);
        }
        let fd = -1;
        try {
          fd = openSync(full, 'r');
          const buf = Buffer.alloc(8);
          const read = readSync(fd, buf, 0, 8, 0);
          const isPng = read >= 8 && PNG_MAGIC.every((b, i) => buf[i] === b);
          const isJpeg = read >= 3 && JPEG_MAGIC.every((b, i) => buf[i] === b);
          if (!isPng && !isJpeg) {
            reasons.push(`screenshots/${name}: not a PNG or JPEG file (first bytes do not match the PNG or JPEG magic)`);
          }
        } catch {
          reasons.push(`screenshots/${name}: cannot be read`);
        } finally {
          if (fd !== -1) closeSync(fd);
        }
      }
    }
  }

  return reasons;
}

// Human-readable report for a refused entry: the reasons this walk found,
// plus the message buildDossier stopped at.
function refusalReport(dir: string, err: Error): string {
  const reasons = dossierRefusals(dir);
  if (reasons.length === 0) {
    return `main.ts: no dossier.json written: ${err.message}`;
  }
  const lines = [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${reasons.length} reason(s)):`,
    ...reasons.map((r) => `  ${r}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ];
  return lines.join('\n');
}

// buildDossier hands back the dossier as UTF-8 bytes, a plain string, or
// an object — normalise all three to the JSON text that goes on disk.
function dossierText(dossier: unknown): string {
  if (typeof dossier === 'string') return dossier;
  if (dossier instanceof Uint8Array) return new TextDecoder('utf-8').decode(dossier);
  return `${JSON.stringify(dossier, null, 2)}\n`;
}

const scriptDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outputDir, { recursive: true });
rmSync(join(outputDir, 'game'), { recursive: true, force: true });
rmSync(join(outputDir, 'screenshots'), { recursive: true, force: true });
cpSync(join(scriptDir, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(scriptDir, 'screenshots'))) {
  cpSync(join(scriptDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: DOSSIER_MAX_BYTES,
  screenshots: { max: DOSSIER_MAX_IMAGES, max_bytes: SCREENSHOT_MAX_BYTES },
  game_max_files: GAME_MAX_FILES,
  game_max_bytes: GAME_MAX_BYTES,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossierText(dossier));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(refusalReport(outputDir, err));
    process.exitCode = 1;
  } else {
    throw err;
  }
}
