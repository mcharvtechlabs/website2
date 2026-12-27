// Copies the files PDF.js loads at run time into public/pdfjs, so they ship with the app:
// wasm decoders for scanned pages (JBIG2, JPEG 2000) and colour profiles, CMaps for Asian text,
// and the standard fonts used by PDFs that don't embed their fonts.
import { cpSync, mkdirSync, rmSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '../node_modules/pdfjs-dist');
const dest = join(here, '../public/pdfjs');
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) {
  cpSync(join(src, dir), join(dest, dir), { recursive: true, filter: (p) => !/LICENSE|quickjs/i.test(p.split(/[\\/]/).pop() || '') || !/\./.test(p.split(/[\\/]/).pop() || '') });
}
console.log('PDF.js assets copied to public/pdfjs');
