/**
 * Where the app keeps its runtime data (reviews, appointments, slot booking, the Testi sign-in).
 *
 * Hostinger runs every deploy from a new folder (.../hbuilds/versions/<id>/nodejs), so a
 * data/ folder inside the app is emptied on each deploy. There the data lives next to the
 * builds instead: .../domains/<site>/website2-data. Elsewhere it stays in <app>/data.
 * DATA_DIR overrides both.
 *
 * On first use, files from the app's data/ folder (tracked in git) are copied in, so
 * existing reviews etc. carry over; files already there are never overwritten.
 */
import fs from 'fs';
import { dirname, join, resolve, sep } from 'path';
import { fileURLToPath } from 'url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function pick() {
  const explicit = (process.env.DATA_DIR || '').trim();
  if (explicit) return resolve(explicit);
  const marker = `${sep}hbuilds${sep}`;
  const i = appRoot.indexOf(marker);
  if (i > 0) return join(appRoot.slice(0, i), 'website2-data');
  return join(appRoot, 'data');
}

export const dataDir = pick();
const bundled = join(appRoot, 'data');

if (dataDir !== bundled) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    for (const name of fs.existsSync(bundled) ? fs.readdirSync(bundled) : []) {
      const to = join(dataDir, name);
      if (/\.(lock|tmp)$/.test(name)) continue; // runtime files, never carried over
      if (!fs.existsSync(to) && fs.statSync(join(bundled, name)).isFile()) fs.copyFileSync(join(bundled, name), to);
    }
    console.log(`✓ Data folder: ${dataDir}`);
  } catch (e) {
    console.error(`Data folder ${dataDir} could not be prepared: ${e.message}`);
  }
}
