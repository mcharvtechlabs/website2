/**
 * Word (.docx), Excel (.xlsx) and PowerPoint (.pptx): reading enough of the file to show it,
 * and adding seals as floating pictures, so the result stays a normal editable Office file.
 * The rest of the file is left exactly as it was.
 */
import JSZip from 'jszip';
import { normDeg } from './coords';

export const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
  x: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
  xdr: 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
};
const REL_IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const REL_DRAWING = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing';
export const EMU_PER_PT = 12700;

/** One seal to add: its PNG and where it goes, in points from the page's top-left corner. */
export interface SealItem {
  page: number;
  png: Uint8Array;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

// ---------- small XML / zip helpers ----------

export const parseXml = (s: string) => {
  const d = new DOMParser().parseFromString(s, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('The file is damaged (unreadable XML)');
  return d;
};
const serialize = (d: Document) => {
  const s = new XMLSerializer().serializeToString(d);
  return s.startsWith('<?xml') ? s : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`;
};
async function readXml(zip: JSZip, path: string) {
  const f = zip.file(path);
  if (!f) throw new Error(`The file is incomplete (${path} is missing)`);
  return parseXml(await f.async('string'));
}
const emu = (pt: number) => Math.round(pt * EMU_PER_PT);
const rot = (deg: number) => Math.round(normDeg(deg) * 60000) % 21600000;
const els = (parent: Document | Element, ns: string, name: string) => Array.from(parent.getElementsByTagNameNS(ns, name));
const child = (parent: Element, ns: string, name: string) =>
  Array.from(parent.children).find((c) => c.namespaceURI === ns && c.localName === name) || null;

/** Parses an XML fragment with the usual Office prefixes and returns its root, ready to insert into `into`. */
function fragment(into: Document, xml: string): Element {
  const decl = Object.entries(NS).map(([k, v]) => `xmlns:${k}="${v}"`).join(' ');
  const d = parseXml(`<root ${decl}>${xml}</root>`);
  return into.importNode(d.documentElement.firstElementChild!, true) as Element;
}

/** Folder of a part ("word/document.xml" -> "word/") and its relationships file. */
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
const relsOf = (path: string) => `${dirOf(path)}_rels/${path.slice(path.lastIndexOf('/') + 1)}.rels`;
/** Resolves a relationship target against the part that refers to it. */
export function resolvePath(fromPart: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dirOf(fromPart) + target).split('/');
  const out: string[] = [];
  for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
  return out.join('/');
}

async function readRels(zip: JSZip, part: string): Promise<Document> {
  const f = zip.file(relsOf(part));
  return parseXml(f ? await f.async('string') : `<Relationships xmlns="${NS.rel}"/>`);
}
export async function relTargets(zip: JSZip, part: string): Promise<Map<string, { type: string; path: string }>> {
  const rels = await readRels(zip, part);
  const m = new Map<string, { type: string; path: string }>();
  for (const r of els(rels, NS.rel, 'Relationship')) {
    if (r.getAttribute('TargetMode') === 'External') continue;
    m.set(r.getAttribute('Id')!, { type: r.getAttribute('Type') || '', path: resolvePath(part, r.getAttribute('Target') || '') });
  }
  return m;
}
/** Adds a relationship and returns its new id. */
function addRel(rels: Document, type: string, target: string): string {
  const used = new Set(els(rels, NS.rel, 'Relationship').map((r) => r.getAttribute('Id')));
  let n = 1;
  while (used.has(`rIdSeal${n}`)) n++;
  const id = `rIdSeal${n}`;
  const r = rels.createElementNS(NS.rel, 'Relationship');
  r.setAttribute('Id', id);
  r.setAttribute('Type', type);
  r.setAttribute('Target', target);
  rels.documentElement.appendChild(r);
  return id;
}
/** Relative path from one part's folder to another part. */
function relativeTarget(fromPart: string, toPath: string) {
  const from = dirOf(fromPart).split('/').filter(Boolean);
  const to = toPath.split('/');
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  return [...from.slice(i).map(() => '..'), ...to.slice(i)].join('/');
}
/** Stores a seal PNG in the package under a free name and returns its path. */
function addMedia(zip: JSZip, folder: string, png: Uint8Array): string {
  let n = 1;
  while (zip.file(`${folder}mcharv-seal-${n}.png`)) n++;
  const path = `${folder}mcharv-seal-${n}.png`;
  zip.file(path, png);
  return path;
}
async function ensureContentTypes(zip: JSZip, overrides: [string, string][] = []) {
  const ct = await readXml(zip, '[Content_Types].xml');
  const root = ct.documentElement;
  if (!els(ct, NS.ct, 'Default').some((d) => d.getAttribute('Extension')?.toLowerCase() === 'png')) {
    const d = ct.createElementNS(NS.ct, 'Default');
    d.setAttribute('Extension', 'png');
    d.setAttribute('ContentType', 'image/png');
    root.insertBefore(d, root.firstChild);
  }
  for (const [part, type] of overrides) {
    if (els(ct, NS.ct, 'Override').some((o) => o.getAttribute('PartName') === `/${part}`)) continue;
    const o = ct.createElementNS(NS.ct, 'Override');
    o.setAttribute('PartName', `/${part}`);
    o.setAttribute('ContentType', type);
    root.appendChild(o);
  }
  zip.file('[Content_Types].xml', serialize(ct));
}
const save = (zip: JSZip) => zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });

/** The picture element shared by Word, Excel and PowerPoint (namespace prefix differs). */
function picXml(prefix: 'pic' | 'xdr' | 'p', id: number, relId: string, it: SealItem) {
  const nv = prefix === 'p'
    ? `<p:nvPicPr><p:cNvPr id="${id}" name="Company seal ${id}" descr="Company seal"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
    : `<${prefix}:nvPicPr><${prefix}:cNvPr id="${id}" name="Company seal ${id}" descr="Company seal"/><${prefix}:cNvPicPr><a:picLocks noChangeAspect="1"/></${prefix}:cNvPicPr></${prefix}:nvPicPr>`;
  const off = prefix === 'p' ? `<a:off x="${emu(it.x)}" y="${emu(it.y)}"/>` : '<a:off x="0" y="0"/>';
  return `<${prefix}:pic>${nv}<${prefix}:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></${prefix}:blipFill>`
    + `<${prefix}:spPr><a:xfrm rot="${rot(it.rotation)}">${off}<a:ext cx="${emu(it.w)}" cy="${emu(it.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></${prefix}:spPr></${prefix}:pic>`;
}

// ---------- Word ----------

/**
 * Places in document.xml where a seal can be anchored: the start of every paragraph, and just after
 * every run holding a page break (Word's own or the one it saved where the page ended last time).
 * The preview marks the same places, so the first mark on each shown page tells where that page starts.
 */
export function docxPoints(doc: Document): { p: Element; before: Node | null }[] {
  const body = els(doc, NS.w, 'body')[0];
  if (!body) return [];
  const out: { p: Element; before: Node | null }[] = [];
  for (const p of els(body, NS.w, 'p')) {
    // Skip paragraphs inside text boxes and other drawings
    let a = p.parentElement, nested = false;
    while (a && a !== body) { if (a.localName === 'txbxContent' || a.localName === 'drawing' || a.localName === 'pict') { nested = true; break; } a = a.parentElement; }
    if (nested) continue;
    const kids = Array.from(p.children);
    const first = kids.find((k) => !(k.namespaceURI === NS.w && k.localName === 'pPr')) || null;
    out.push({ p, before: first });
    for (const k of kids) {
      if (k.namespaceURI !== NS.w || k.localName !== 'r') continue;
      const pageBreak = els(k, NS.w, 'br').some((b) => b.getAttributeNS(NS.w, 'type') === 'page') || els(k, NS.w, 'lastRenderedPageBreak').length > 0;
      if (pageBreak) out.push({ p, before: k.nextSibling });
    }
  }
  return out;
}

export const DOCX_MARK = 'mcharvsealpt_';

/** A copy of the document with a bookmark at every anchor place, for the preview only. */
export async function docxWithMarks(bytes: Uint8Array): Promise<{ bytes: Uint8Array; points: number }> {
  const zip = await JSZip.loadAsync(bytes);
  const doc = await readXml(zip, 'word/document.xml');
  const points = docxPoints(doc);
  points.forEach((pt, i) => {
    const b = doc.createElementNS(NS.w, 'w:bookmarkStart');
    b.setAttributeNS(NS.w, 'w:id', String(900000 + i));
    b.setAttributeNS(NS.w, 'w:name', `${DOCX_MARK}${i}`);
    pt.p.insertBefore(b, pt.before);
  });
  zip.file('word/document.xml', serialize(doc));
  return { bytes: await save(zip), points: points.length };
}

/**
 * Adds seals to a Word file. `pagePoints[i]` is the anchor place for shown page i (from the preview).
 * Each seal is a floating picture positioned from the page's top-left corner, behind the text like
 * real ink under a signature.
 */
export async function addDocxSeals(bytes: Uint8Array, items: SealItem[], pagePoints: number[], header?: DocxHeader): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const part = 'word/document.xml';
  const doc = await readXml(zip, part);
  const rels = await readRels(zip, part);
  const points = docxPoints(doc);
  if (!points.length && items.length) throw new Error('This Word file has no text to attach the seal to');
  let nextId = Math.max(0, ...els(doc, NS.wp, 'docPr').map((d) => Number(d.getAttribute('id')) || 0)) + 1;
  // Places are element references, so inserting one seal never moves another's place
  const planned = items.map((it) => ({ it, point: points[Math.min(points.length - 1, Math.max(0, pagePoints[it.page] ?? 0))] }));
  for (const { it, point } of planned) {
    const media = addMedia(zip, 'word/media/', it.png);
    const relId = addRel(rels, REL_IMAGE, relativeTarget(part, media));
    const id = nextId++;
    const run = fragment(doc, `<w:r><w:rPr><w:noProof/></w:rPr><w:drawing>`
      + `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251659264 + id}" behindDoc="1" locked="0" layoutInCell="0" allowOverlap="1">`
      + `<wp:simplePos x="0" y="0"/>`
      + `<wp:positionH relativeFrom="page"><wp:posOffset>${emu(it.x)}</wp:posOffset></wp:positionH>`
      + `<wp:positionV relativeFrom="page"><wp:posOffset>${emu(it.y)}</wp:posOffset></wp:positionV>`
      + `<wp:extent cx="${emu(it.w)}" cy="${emu(it.h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>`
      + `<wp:docPr id="${id}" name="Company seal ${id}" descr="Company seal"/>`
      + `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">${picXml('pic', id, relId, it)}</a:graphicData></a:graphic>`
      + `</wp:anchor></w:drawing></w:r>`);
    point.p.insertBefore(run, point.before);
  }
  const overrides = header ? await addDocxHeader(zip, doc, rels, header, nextId + 1) : [];
  zip.file(part, serialize(doc));
  zip.file(relsOf(part), serialize(rels));
  await ensureContentTypes(zip, overrides);
  return save(zip);
}

/** Company header for a Word file: goes into Word's own page header, so the text moves down to make room. */
export interface DocxHeader {
  png: Uint8Array;
  /** Position and size in points from the page's top-left corner */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Only on the first page (otherwise every page) */
  firstOnly: boolean;
}

const REL_HEADER = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header';
const CT_HEADER = 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml';
// sectPr children that must come after <w:titlePg>
const AFTER_TITLEPG = ['textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings', 'sectPrChange'];
const twips = (pt: number) => Math.round(pt * 20);

/** The header paragraph: the picture inline, indented so it starts at x however wide the margins are. */
function headerParagraphXml(h: DocxHeader, relId: string, id: number, marginLeft: number, marginRight: number, pageW: number) {
  const left = twips(h.x - marginLeft);
  const right = twips(pageW - marginRight - (h.x + h.w));
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="${left}" w:right="${right}"/><w:jc w:val="left"/></w:pPr>`
    + `<w:r><w:rPr><w:noProof/></w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">`
    + `<wp:extent cx="${emu(h.w)}" cy="${emu(h.h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`
    + `<wp:docPr id="${id}" name="Company header" descr="Company header"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
    + picXml('pic', id, relId, { page: 0, png: h.png, x: 0, y: 0, w: h.w, h: h.h, rotation: 0 })
    + `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

async function addDocxHeader(zip: JSZip, doc: Document, docRels: Document, header: DocxHeader, firstDocPrId: number): Promise<[string, string][]> {
  const overrides: [string, string][] = [];
  const body = els(doc, NS.w, 'body')[0];
  const sections = els(body, NS.w, 'sectPr').filter((sp) => sp.parentElement === body || sp.parentElement?.localName === 'pPr');
  if (!sections.length) {
    const sp = doc.createElementNS(NS.w, 'w:sectPr');
    body.appendChild(sp);
    sections.push(sp);
  }
  const type = header.firstOnly ? 'first' : 'default';
  const targets = await relTargets(zip, 'word/document.xml');
  const done = new Map<string, true>(); // header parts already given the picture
  let id = firstDocPrId;
  // With "first page only", only the first section gets it
  for (const sp of header.firstOnly ? sections.slice(0, 1) : sections) {
    const mar = child(sp, NS.w, 'pgMar');
    const size = child(sp, NS.w, 'pgSz');
    const num = (el: Element | null, attr: string, fallback: number) => {
      const v = el?.getAttributeNS(NS.w, attr);
      return v ? Number(v) / 20 : fallback;
    };
    const pageW = num(size, 'w', 595.3), mLeft = num(mar, 'left', 72), mRight = num(mar, 'right', 72);
    // Find this section's header of that type, or make a new one
    const ref = els(sp, NS.w, 'headerReference').find((r) => r.getAttributeNS(NS.w, 'type') === type);
    let part: string;
    let hdr: Document;
    const existing = ref && targets.get(ref.getAttributeNS(NS.r, 'id') || '');
    if (existing && zip.file(existing.path)) {
      part = existing.path;
      hdr = await readXml(zip, part);
    } else {
      let n = 1;
      while (zip.file(`word/header-seal${n}.xml`)) n++;
      part = `word/header-seal${n}.xml`;
      hdr = parseXml(`<w:hdr xmlns:w="${NS.w}" xmlns:r="${NS.r}"/>`);
      const relId = addRel(docRels, REL_HEADER, relativeTarget('word/document.xml', part));
      if (ref) ref.setAttributeNS(NS.r, 'r:id', relId);
      else {
        const r = doc.createElementNS(NS.w, 'w:headerReference');
        r.setAttributeNS(NS.w, 'w:type', type);
        r.setAttributeNS(NS.r, 'r:id', relId);
        sp.insertBefore(r, sp.firstChild); // header references come first in a section
      }
      overrides.push([part, CT_HEADER]);
    }
    if (header.firstOnly && !child(sp, NS.w, 'titlePg')) {
      const t = doc.createElementNS(NS.w, 'w:titlePg');
      sp.insertBefore(t, Array.from(sp.children).find((c) => AFTER_TITLEPG.includes(c.localName)) || null);
    }
    // The header starts this far from the top of the page; Word pushes the text below it
    if (mar) mar.setAttributeNS(NS.w, 'w:header', String(twips(header.y)));
    if (done.has(part)) continue;
    done.set(part, true);
    const rels = await readRels(zip, part);
    const media = addMedia(zip, 'word/media/', header.png);
    const relId = addRel(rels, REL_IMAGE, relativeTarget(part, media));
    const para = fragment(hdr, headerParagraphXml(header, relId, id++, mLeft, mRight, pageW));
    hdr.documentElement.insertBefore(para, hdr.documentElement.firstChild);
    zip.file(part, serialize(hdr));
    zip.file(relsOf(part), serialize(rels));
  }
  return overrides;
}

// ---------- Excel ----------

export interface SheetData {
  name: string;
  path: string;
  /** Column widths and row heights in points (index 0 = column A / row 1) */
  cols: number[];
  rows: number[];
  cells: Map<string, string>; // "r,c" -> text
  merges: { r0: number; c0: number; r1: number; c1: number }[];
}

const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
function cellRef(ref: string) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref.toUpperCase());
  return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null;
}
/** Excel column width (in characters of the default font) to points, for an 11 pt Calibri workbook. */
export const excelColPt = (chars: number) => Math.trunc(((256 * chars + Math.trunc(128 / 7)) / 256) * 7) * 0.75;

export async function readXlsx(bytes: Uint8Array): Promise<SheetData[]> {
  const zip = await JSZip.loadAsync(bytes);
  const wbPart = 'xl/workbook.xml';
  const wb = await readXml(zip, wbPart);
  const wbRels = await relTargets(zip, wbPart);
  const strings: string[] = [];
  const sstEntry = [...wbRels.values()].find((r) => r.type.endsWith('/sharedStrings'));
  if (sstEntry && zip.file(sstEntry.path)) {
    const sst = await readXml(zip, sstEntry.path);
    for (const si of els(sst, NS.x, 'si')) strings.push(els(si, NS.x, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent || '').join(''));
  }
  const sheets: SheetData[] = [];
  for (const s of els(wb, NS.x, 'sheet')) {
    const rel = wbRels.get(s.getAttributeNS(NS.r, 'id') || '');
    if (!rel || !rel.type.endsWith('/worksheet') || !zip.file(rel.path)) continue; // chart sheets have no cells
    const ws = await readXml(zip, rel.path);
    const fmt = els(ws, NS.x, 'sheetFormatPr')[0];
    const defRow = Number(fmt?.getAttribute('defaultRowHeight')) || 15;
    // Default column: base width in characters plus padding, rounded up to 8 px (8 characters = 64 px)
    const defColPt = Number(fmt?.getAttribute('defaultColWidth'))
      ? excelColPt(Number(fmt!.getAttribute('defaultColWidth')))
      : Math.ceil(((Number(fmt?.getAttribute('baseColWidth')) || 8) * 7 + 5) / 8) * 8 * 0.75;
    const cells = new Map<string, string>();
    let maxR = 0, maxC = 0;
    const rowHt = new Map<number, number>();
    for (const row of els(ws, NS.x, 'row')) {
      const r = Number(row.getAttribute('r')) - 1;
      if (r >= 0) {
        if (row.getAttribute('hidden') === '1' || row.getAttribute('hidden') === 'true') rowHt.set(r, 0);
        else if (row.getAttribute('ht')) rowHt.set(r, Number(row.getAttribute('ht')));
      }
      for (const c of els(row, NS.x, 'c')) {
        const ref = cellRef(c.getAttribute('r') || '');
        if (!ref) continue;
        const t = c.getAttribute('t');
        const v = els(c, NS.x, 'v')[0]?.textContent ?? '';
        let text = v;
        if (t === 's') text = strings[Number(v)] ?? '';
        else if (t === 'inlineStr') text = els(c, NS.x, 't').map((x) => x.textContent || '').join('');
        else if (t === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
        else if (v && !t && /^-?\d+\.\d{6,}$/.test(v)) text = String(Math.round(Number(v) * 1e4) / 1e4);
        if (text === '') continue;
        cells.set(`${ref.r},${ref.c}`, text);
        maxR = Math.max(maxR, ref.r);
        maxC = Math.max(maxC, ref.c);
      }
    }
    const colW = new Map<number, number>();
    for (const col of els(ws, NS.x, 'col')) {
      const min = Number(col.getAttribute('min')) - 1, max = Math.min(Number(col.getAttribute('max')) - 1, 300);
      const hidden = col.getAttribute('hidden') === '1' || col.getAttribute('hidden') === 'true';
      const w = hidden ? 0 : col.getAttribute('width') ? excelColPt(Number(col.getAttribute('width'))) : defColPt;
      for (let i = min; i <= max; i++) colW.set(i, w);
    }
    const merges = els(ws, NS.x, 'mergeCell').map((m) => {
      const [a, b] = (m.getAttribute('ref') || '').split(':').map(cellRef);
      return a && b ? { r0: a.r, c0: a.c, r1: b.r, c1: b.c } : null;
    }).filter((m): m is NonNullable<typeof m> => !!m);
    // Show the used area plus some room around it for the seal
    const nCols = Math.max(maxC + 4, 10), nRows = Math.max(maxR + 12, 30);
    sheets.push({
      name: s.getAttribute('name') || `Sheet ${sheets.length + 1}`,
      path: rel.path,
      cols: Array.from({ length: nCols }, (_, i) => colW.get(i) ?? defColPt),
      rows: Array.from({ length: nRows }, (_, i) => rowHt.get(i) ?? defRow),
      cells,
      merges,
    });
  }
  if (!sheets.length) throw new Error('This workbook has no worksheets');
  return sheets;
}

/** Column/row a point falls in, and the offset inside it. */
function gridCell(sizes: number[], at: number) {
  let i = 0, start = 0;
  while (i < sizes.length - 1 && start + sizes[i] <= at) { start += sizes[i]; i++; }
  return { index: i, offset: Math.max(0, at - start) };
}

// Elements that must come after <drawing> in a worksheet
const AFTER_DRAWING = ['legacyDrawing', 'legacyDrawingHF', 'drawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];

export async function addXlsxSeals(bytes: Uint8Array, items: SealItem[], sheets: SheetData[]): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const overrides: [string, string][] = [];
  for (const [index, sheet] of sheets.entries()) {
    const mine = items.filter((it) => it.page === index);
    if (!mine.length) continue;
    const ws = await readXml(zip, sheet.path);
    const sheetRels = await readRels(zip, sheet.path);
    const targets = await relTargets(zip, sheet.path);
    // Use the sheet's drawing if it has one, otherwise add one
    const existing = els(ws, NS.x, 'drawing')[0];
    let drawingPath: string;
    let drawing: Document;
    if (existing && targets.get(existing.getAttributeNS(NS.r, 'id') || '')) {
      drawingPath = targets.get(existing.getAttributeNS(NS.r, 'id')!)!.path;
      drawing = await readXml(zip, drawingPath);
    } else {
      let n = 1;
      while (zip.file(`xl/drawings/drawing${n}.xml`)) n++;
      drawingPath = `xl/drawings/drawing${n}.xml`;
      drawing = parseXml(`<xdr:wsDr xmlns:xdr="${NS.xdr}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"/>`);
      const relId = addRel(sheetRels, REL_DRAWING, relativeTarget(sheet.path, drawingPath));
      const el = ws.createElementNS(NS.x, 'drawing');
      el.setAttributeNS(NS.r, 'r:id', relId);
      const root = ws.documentElement;
      const after = Array.from(root.children).find((c) => AFTER_DRAWING.includes(c.localName)) || null;
      root.insertBefore(el, after);
      overrides.push([drawingPath, 'application/vnd.openxmlformats-officedocument.drawing+xml']);
      zip.file(sheet.path, serialize(ws));
      zip.file(relsOf(sheet.path), serialize(sheetRels));
    }
    const drawingRels = await readRels(zip, drawingPath);
    let nextId = Math.max(0, ...els(drawing, NS.xdr, 'cNvPr').map((c) => Number(c.getAttribute('id')) || 0)) + 1;
    for (const it of mine) {
      const media = addMedia(zip, 'xl/media/', it.png);
      const relId = addRel(drawingRels, REL_IMAGE, relativeTarget(drawingPath, media));
      const c = gridCell(sheet.cols, it.x), r = gridCell(sheet.rows, it.y);
      const anchor = fragment(drawing, `<xdr:oneCellAnchor><xdr:from><xdr:col>${c.index}</xdr:col><xdr:colOff>${emu(c.offset)}</xdr:colOff>`
        + `<xdr:row>${r.index}</xdr:row><xdr:rowOff>${emu(r.offset)}</xdr:rowOff></xdr:from><xdr:ext cx="${emu(it.w)}" cy="${emu(it.h)}"/>`
        + `${picXml('xdr', nextId++, relId, it)}<xdr:clientData/></xdr:oneCellAnchor>`);
      drawing.documentElement.appendChild(anchor);
    }
    zip.file(drawingPath, serialize(drawing));
    zip.file(relsOf(drawingPath), serialize(drawingRels));
  }
  await ensureContentTypes(zip, overrides);
  return save(zip);
}

// ---------- PowerPoint ----------

export interface SlideShape {
  x: number; y: number; w: number; h: number; rotation: number;
  /** Paragraphs of text with their size in points */
  text?: { text: string; size: number; bold: boolean; align: string }[];
  image?: string; // blob URL
  fill?: string;
  /** Vertical text position in the box */
  anchor?: 'start' | 'center' | 'end';
}
export interface SlideData { path: string; shapes: SlideShape[]; background?: string }

const pt = (v: string | null) => (Number(v) || 0) / EMU_PER_PT;
interface Xf { x: number; y: number; w: number; h: number; rotation: number }
function readXfrm(el: Element | null): Xf | null {
  if (!el) return null;
  const off = child(el, NS.a, 'off'), ext = child(el, NS.a, 'ext');
  if (!off || !ext) return null;
  return { x: pt(off.getAttribute('x')), y: pt(off.getAttribute('y')), w: pt(ext.getAttribute('cx')), h: pt(ext.getAttribute('cy')), rotation: (Number(el.getAttribute('rot')) || 0) / 60000 };
}
const phKey = (sp: Element) => {
  const ph = els(sp, NS.p, 'ph')[0];
  return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') } : null;
};

export async function readPptx(bytes: Uint8Array): Promise<{ width: number; height: number; slides: SlideData[]; urls: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const presPart = 'ppt/presentation.xml';
  const pres = await readXml(zip, presPart);
  const sz = els(pres, NS.p, 'sldSz')[0];
  const width = pt(sz?.getAttribute('cx') ?? '9144000'), height = pt(sz?.getAttribute('cy') ?? '6858000');
  const presRels = await relTargets(zip, presPart);
  const urls: string[] = [];
  const slides: SlideData[] = [];
  for (const id of els(pres, NS.p, 'sldId')) {
    const rel = presRels.get(id.getAttributeNS(NS.r, 'id') || '');
    if (!rel || !zip.file(rel.path)) continue;
    const slide = await readXml(zip, rel.path);
    const rels = await relTargets(zip, rel.path);
    // Placeholders without a position take it from the layout, then the master
    const layoutPath = [...rels.values()].find((r) => r.type.endsWith('/slideLayout'))?.path;
    const inherited: Element[] = [];
    if (layoutPath && zip.file(layoutPath)) {
      const layout = await readXml(zip, layoutPath);
      inherited.push(...els(layout, NS.p, 'sp'));
      const masterPath = [...(await relTargets(zip, layoutPath)).values()].find((r) => r.type.endsWith('/slideMaster'))?.path;
      if (masterPath && zip.file(masterPath)) inherited.push(...els(await readXml(zip, masterPath), NS.p, 'sp'));
    }
    const findInherited = (sp: Element) => {
      const k = phKey(sp);
      if (!k) return null;
      // Layout first, then master; the first one that actually has a position wins
      for (const e of inherited) {
        const o = phKey(e);
        if (!o || !((k.idx && o.idx === k.idx) || o.type === k.type)) continue;
        const xf = readXfrm(els(e, NS.a, 'xfrm')[0] ?? null);
        if (xf) return xf;
      }
      return null;
    };
    const shapes: SlideShape[] = [];
    const imageUrl = async (relId: string | null) => {
      const r = relId ? rels.get(relId) : null;
      const f = r && zip.file(r.path);
      if (!f || !/\.(png|jpe?g|gif|bmp|svg)$/i.test(r!.path)) return undefined;
      const blob = new Blob([await f.async('uint8array') as BlobPart], { type: /svg$/i.test(r!.path) ? 'image/svg+xml' : `image/${r!.path.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg')}` });
      const u = URL.createObjectURL(blob);
      urls.push(u);
      return u;
    };
    // Walk the shape tree; groups map their children's coordinates into the slide's
    const walk = async (container: Element, map: (f: Xf) => Xf) => {
      for (const el of Array.from(container.children)) {
        if (el.namespaceURI !== NS.p) continue;
        if (el.localName === 'grpSp') {
          const gx = els(child(el, NS.p, 'grpSpPr')!, NS.a, 'xfrm')[0];
          const off = readXfrm(gx ?? null);
          const chOff = gx && child(gx, NS.a, 'chOff'), chExt = gx && child(gx, NS.a, 'chExt');
          if (off && chOff && chExt) {
            const cx = pt(chOff.getAttribute('x')), cy = pt(chOff.getAttribute('y'));
            const sx = off.w / (pt(chExt.getAttribute('cx')) || off.w || 1), sy = off.h / (pt(chExt.getAttribute('cy')) || off.h || 1);
            await walk(el, (f) => map({ x: off.x + (f.x - cx) * sx, y: off.y + (f.y - cy) * sy, w: f.w * sx, h: f.h * sy, rotation: f.rotation }));
          } else await walk(el, map);
          continue;
        }
        const spPr = child(el, NS.p, 'spPr');
        let xf = readXfrm(spPr ? els(spPr, NS.a, 'xfrm')[0] ?? null : null) ?? (el.localName === 'sp' ? findInherited(el) : null);
        if (!xf) continue;
        xf = map(xf);
        const shape: SlideShape = { ...xf };
        if (el.localName === 'pic') {
          shape.image = await imageUrl(els(el, NS.a, 'blip')[0]?.getAttributeNS(NS.r, 'embed') ?? null);
        } else if (el.localName === 'sp') {
          const solid = spPr && child(spPr, NS.a, 'solidFill');
          const srgb = solid && child(solid, NS.a, 'srgbClr');
          if (srgb) shape.fill = `#${srgb.getAttribute('val')}`;
          const body = child(el, NS.p, 'txBody');
          if (body) {
            const isTitle = /title/i.test(phKey(el)?.type || '');
            const anchor = child(body, NS.a, 'bodyPr')?.getAttribute('anchor');
            shape.anchor = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'end' : anchor === 't' ? 'start' : isTitle ? 'center' : 'start';
            shape.text = els(body, NS.a, 'p').map((p) => {
              const runs = els(p, NS.a, 'r');
              const rPr = runs[0] && child(runs[0], NS.a, 'rPr');
              return {
                text: runs.map((r) => child(r, NS.a, 't')?.textContent || '').join(''),
                size: (Number(rPr?.getAttribute('sz')) || (isTitle ? 4000 : 1800)) / 100,
                bold: rPr?.getAttribute('b') === '1',
                align: child(p, NS.a, 'pPr')?.getAttribute('algn') === 'ctr' ? 'center' : child(p, NS.a, 'pPr')?.getAttribute('algn') === 'r' ? 'right' : 'left',
              };
            });
          }
        } else continue;
        shapes.push(shape);
      }
    };
    const tree = els(slide, NS.p, 'spTree')[0];
    if (tree) await walk(tree, (f) => f);
    const bgFill = els(slide, NS.p, 'bg')[0] && els(els(slide, NS.p, 'bg')[0], NS.a, 'srgbClr')[0];
    slides.push({ path: rel.path, shapes, background: bgFill ? `#${bgFill.getAttribute('val')}` : undefined });
  }
  if (!slides.length) throw new Error('This presentation has no slides');
  return { width, height, slides, urls };
}

export async function addPptxSeals(bytes: Uint8Array, items: SealItem[], slides: SlideData[]): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  for (const [index, s] of slides.entries()) {
    const mine = items.filter((it) => it.page === index);
    if (!mine.length) continue;
    const slide = await readXml(zip, s.path);
    const rels = await readRels(zip, s.path);
    const tree = els(slide, NS.p, 'spTree')[0];
    if (!tree) continue;
    let nextId = Math.max(0, ...els(slide, NS.p, 'cNvPr').map((c) => Number(c.getAttribute('id')) || 0)) + 1;
    for (const it of mine) {
      const media = addMedia(zip, 'ppt/media/', it.png);
      const relId = addRel(rels, REL_IMAGE, relativeTarget(s.path, media));
      const pic = fragment(slide, picXml('p', nextId++, relId, it));
      const ext = child(tree, NS.p, 'extLst');
      tree.insertBefore(pic, ext);
    }
    zip.file(s.path, serialize(slide));
    zip.file(relsOf(s.path), serialize(rels));
  }
  await ensureContentTypes(zip);
  return save(zip);
}
