/**
 * Loading documents and exporting them with seals: PDF (PDF.js to show, pdf-lib to export),
 * images (canvas), and Word, Excel and PowerPoint (see office.ts). Everything stays in the browser.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { BlendMode, PDFDocument, degrees } from 'pdf-lib';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { buildSealSvg, sealAspect, type SealDesign } from './seal';
import { buildLetterheadSvg, letterheadAspect, type LetterheadDesign } from './letterhead';
import { displaySize, placementToPdfDraw, type PageBox, type Placement } from './coords';
import { canvasToBlob, canvasToPngBytes, loadImage, ptToPixels, setPngDpi, svgToCanvas } from './raster';
import { pxToPt } from './units';
import { addDocxSeals, addPptxSeals, addXlsxSeals, DOCX_MARK, docxWithMarks, readPptx, readXlsx, type DocxHeader, type SealItem, type SheetData, type SlideData } from './office';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Files PDF.js loads while drawing pages (copied into public/pdfjs at build time). Without them,
 * scanned pages (JBIG2 / JPEG 2000 images) come out blank and some fonts don't show.
 */
const PDFJS_ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;
export const PDFJS_OPTIONS = {
  wasmUrl: `${PDFJS_ASSETS}wasm/`,
  iccUrl: `${PDFJS_ASSETS}iccs/`,
  cMapUrl: `${PDFJS_ASSETS}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${PDFJS_ASSETS}standard_fonts/`,
};

export interface PageInfo {
  /** Displayed size in points (after the page's /Rotate) */
  width: number;
  height: number;
  box: PageBox;
}

const flat = (w: number, h: number): PageInfo => ({ width: w, height: h, box: { x0: 0, y0: 0, width: w, height: h, rotation: 0 } });

export type LoadedDoc =
  | { kind: 'pdf'; name: string; bytes: Uint8Array; pdf: PDFDocumentProxy; pages: PageInfo[] }
  | { kind: 'image'; name: string; mime: string; url: string; img: HTMLImageElement; pages: PageInfo[] }
  /** Word: pages as rendered by docx-preview, and where each page starts in the document */
  | { kind: 'docx'; name: string; bytes: Uint8Array; sections: HTMLElement[]; styles: HTMLElement; pagePoints: number[]; pages: PageInfo[] }
  | { kind: 'xlsx'; name: string; bytes: Uint8Array; sheets: SheetData[]; pages: PageInfo[] }
  | { kind: 'pptx'; name: string; bytes: Uint8Array; slides: SlideData[]; urls: string[]; pages: PageInfo[] };

export const ACCEPTED = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.docx,.xlsx,.xlsm,.pptx,application/pdf,image/*,'
  + 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,'
  + 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,'
  + 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const OFFICE_MIME: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const MAX_BYTES = 80 * 1024 * 1024;

const ext = (name: string) => (/\.([^.]+)$/.exec(name)?.[1] || '').toLowerCase();

async function loadDocx(name: string, bytes: Uint8Array): Promise<LoadedDoc> {
  const { renderAsync } = await import('docx-preview');
  const marked = await docxWithMarks(bytes);
  const body = document.createElement('div');
  const styles = document.createElement('div');
  styles.hidden = true;
  document.body.appendChild(styles);
  try {
    await renderAsync(marked.bytes, body, styles, {
      className: 'docx', inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false,
      renderComments: false, renderChanges: false, useBase64URL: true, experimental: true,
    });
  } catch (e) {
    styles.remove();
    throw new Error(`This Word file could not be opened: ${(e as Error).message}`);
  }
  const sections = Array.from(body.children).filter((c): c is HTMLElement => c.tagName === 'SECTION');
  if (!sections.length) { styles.remove(); throw new Error('This Word file looks empty'); }
  // First anchor mark on each page; a page without one uses the next page's (or the last mark)
  const firsts = sections.map((s) => {
    const m = s.querySelector(`[id^="${DOCX_MARK}"]`);
    return m ? Number(m.id.slice(DOCX_MARK.length)) : -1;
  });
  const pagePoints = firsts.map((v, i) => (v >= 0 ? v : firsts.slice(i).find((x) => x >= 0) ?? Math.max(0, marked.points - 1)));
  const ptOf = (v: string, fallback: number) => (/pt$/.test(v) ? parseFloat(v) : fallback);
  const pages = sections.map((s) => flat(ptOf(s.style.width, 612), ptOf(s.style.minHeight, 792)));
  return { kind: 'docx', name, bytes, sections, styles, pagePoints, pages };
}

export async function loadDocument(file: File): Promise<LoadedDoc> {
  if (file.size > MAX_BYTES) throw new Error('The file is larger than 80 MB');
  const name = file.name;
  const e = ext(name);
  if (['doc', 'xls', 'ppt', 'odt', 'ods', 'odp', 'rtf'].includes(e)) {
    const modern = { doc: '.docx', rtf: '.docx', odt: '.docx', xls: '.xlsx', ods: '.xlsx', ppt: '.pptx', odp: '.pptx' }[e];
    throw new Error(`.${e} files can't be edited in the browser. Open it and use File → Save As → ${modern} (or PDF), then open that here.`);
  }
  if (e === 'docx' || e === 'xlsx' || e === 'xlsm' || e === 'pptx') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This file is not a valid Office document (it may be password-protected)');
    try {
      if (e === 'docx') return await loadDocx(name, bytes);
      if (e === 'pptx') {
        const p = await readPptx(bytes);
        return { kind: 'pptx', name, bytes, slides: p.slides, urls: p.urls, pages: p.slides.map(() => flat(p.width, p.height)) };
      }
      const sheets = await readXlsx(bytes);
      return { kind: 'xlsx', name, bytes, sheets, pages: sheets.map((sh) => flat(sh.cols.reduce((a, b) => a + b, 0), sh.rows.reduce((a, b) => a + b, 0))) };
    } catch (err) {
      const msg = (err as Error).message;
      throw new Error(/could not be opened|no worksheets|no slides|looks empty|damaged|incomplete/.test(msg) ? msg : `This file could not be opened: ${msg}`);
    }
  }
  const isPdf = file.type === 'application/pdf' || e === 'pdf';
  const isImage = /^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type) || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(e);
  if (isPdf) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pdf: PDFDocumentProxy;
    try {
      // PDF.js takes ownership of the buffer it is given, so pass a copy
      pdf = await pdfjs.getDocument({ ...PDFJS_OPTIONS, data: bytes.slice() }).promise;
    } catch (e) {
      const msg = (e as Error).message || '';
      throw new Error(/password/i.test(msg) ? 'This PDF is password-protected. Remove the password and try again.' : `This PDF could not be opened: ${msg}`);
    }
    const pages: PageInfo[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const [x0, y0, x1, y1] = page.view; // crop box, unrotated
      const box: PageBox = { x0, y0, width: x1 - x0, height: y1 - y0, rotation: page.rotate || 0 };
      pages.push({ ...displaySize(box), box });
    }
    return { kind: 'pdf', name, bytes, pdf, pages };
  }
  if (isImage) {
    const url = URL.createObjectURL(file);
    const img = await loadImage(url).catch(() => { URL.revokeObjectURL(url); throw new Error('This image could not be opened'); });
    const w = pxToPt(img.naturalWidth), h = pxToPt(img.naturalHeight);
    // JPGs stay JPG; everything else is saved as PNG (keeps transparency)
    const jpeg = file.type === 'image/jpeg' || e === 'jpg' || e === 'jpeg';
    return { kind: 'image', name, mime: jpeg ? 'image/jpeg' : 'image/png', url, img, pages: [flat(w, h)] };
  }
  throw new Error('Please choose a PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx) or image file');
}

export function closeDocument(doc: LoadedDoc | null) {
  if (!doc) return;
  if (doc.kind === 'pdf') doc.pdf.loadingTask.destroy().catch(() => {});
  else if (doc.kind === 'image') URL.revokeObjectURL(doc.url);
  else if (doc.kind === 'docx') doc.styles.remove();
  else if (doc.kind === 'pptx') doc.urls.forEach((u) => URL.revokeObjectURL(u));
}

/**
 * Renders one PDF page into a canvas at `scale` CSS pixels per point.
 * Returns at once with a promise and a cancel function (renders can be superseded by zooming).
 */
export function renderPdfPage(pdf: PDFDocumentProxy, pageIndex: number, canvas: HTMLCanvasElement, scale: number) {
  let task: RenderTask | null = null;
  let cancelled = false;
  const promise = (async () => {
    const page = await pdf.getPage(pageIndex + 1);
    if (cancelled) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const viewport = page.getViewport({ scale: scale * ratio });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
    canvas.style.height = `${Math.floor(viewport.height / ratio)}px`;
    task = page.render({ canvas, viewport });
    await task.promise;
  })();
  return { promise, cancel: () => { cancelled = true; task?.cancel(); } };
}

/** What gets placed: the seal design and the company header design. */
export interface Art {
  design: SealDesign;
  letterhead: LetterheadDesign;
}

/** SVG for one placement: the seal in its ink colour, or the company header. Rotation is applied when drawing. */
function placementSvg(art: Art, p: Placement, opacity = 1) {
  return p.kind === 'header'
    ? buildLetterheadSvg(art.letterhead, { opacity })
    : buildSealSvg(art.design, { colour: p.colour, opacity, idPrefix: `s${p.id}` });
}

/** PNG of one placement, rendered for print quality. */
async function placementPng(art: Art, p: Placement, dpi = 600, opacity = 1) {
  const pw = ptToPixels(p.w, dpi);
  const ph = Math.round(pw * (p.h / p.w));
  return svgToCanvas(placementSvg(art, p, opacity), pw, ph);
}
const cacheKey = (p: Placement) => `${p.kind || 'seal'}|${p.colour}|${Math.round(p.w)}|${Math.round(p.h)}`;

/** A copy of the PDF with every seal drawn on its page. Original content is untouched. */
export async function exportPdf(doc: Extract<LoadedDoc, { kind: 'pdf' }>, art: Art, placements: Placement[]): Promise<Uint8Array> {
  let out: PDFDocument;
  try {
    out = await PDFDocument.load(doc.bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (e) {
    throw new Error(`This PDF cannot be edited: ${(e as Error).message}`);
  }
  const pages = out.getPages();
  const cache = new Map<string, Awaited<ReturnType<typeof out.embedPng>>>();
  for (const p of placements) {
    const page = pages[p.page];
    const info = doc.pages[p.page];
    if (!page || !info) continue;
    const key = cacheKey(p);
    let image = cache.get(key);
    if (!image) {
      image = await out.embedPng(await canvasToPngBytes(await placementPng(art, p)));
      cache.set(key, image);
    }
    const draw = placementToPdfDraw(info.box, p);
    // Multiply: a seal darkens what is under it, like real ink, instead of covering it.
    // The header is printed normally.
    page.drawImage(image, { x: draw.x, y: draw.y, width: draw.width, height: draw.height, rotate: degrees(draw.rotateDeg), opacity: p.opacity, blendMode: p.kind === 'header' ? BlendMode.Normal : BlendMode.Multiply });
  }
  return out.save();
}

/** The image with the seals drawn on it, at its full original resolution. */
export async function exportImage(doc: Extract<LoadedDoc, { kind: 'image' }>, art: Art, placements: Placement[]): Promise<Blob> {
  const { img } = doc;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser');
  if (doc.mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0);
  const pxPerPt = img.naturalWidth / doc.pages[0].width;
  for (const p of placements) {
    const w = p.w * pxPerPt, h = p.h * pxPerPt;
    const seal = await placementPng(art, p, Math.max(300, (pxPerPt * 72) * 2));
    ctx.save();
    ctx.globalAlpha = p.opacity;
    if (p.kind !== 'header') ctx.globalCompositeOperation = 'multiply'; // like real ink
    ctx.translate((p.x + p.w / 2) * pxPerPt, (p.y + p.h / 2) * pxPerPt);
    ctx.rotate((p.rotation * Math.PI) / 180);
    ctx.drawImage(seal, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  return canvasToBlob(canvas, doc.mime, doc.mime === 'image/jpeg' ? 0.95 : undefined);
}

/**
 * Word, Excel or PowerPoint file with the seals added as pictures (600 DPI, ink opacity built in).
 * Office has no "multiply" like ink, so in Word the seal sits behind the text instead.
 */
export async function exportOffice(doc: Extract<LoadedDoc, { kind: 'docx' | 'xlsx' | 'pptx' }>, art: Art, placements: Placement[]): Promise<Blob> {
  const items: SealItem[] = [];
  const cache = new Map<string, Uint8Array>();
  // Word: the company header goes into Word's own page header (every page, or the first page only)
  let header: DocxHeader | undefined;
  const headers = doc.kind === 'docx' ? placements.filter((p) => p.kind === 'header') : [];
  if (headers.length) {
    const h = headers.find((p) => p.page === 0) ?? headers[0];
    const png = setPngDpi(await canvasToPngBytes(await placementPng(art, h, 600, h.opacity)), 600);
    header = { png, x: h.x, y: h.y, w: h.w, h: h.h, firstOnly: doc.pages.length > 1 && headers.every((p) => p.page === 0) };
    placements = placements.filter((p) => p.kind !== 'header');
  }
  for (const p of placements) {
    const key = `${cacheKey(p)}|${p.opacity}`;
    let png = cache.get(key);
    if (!png) {
      png = setPngDpi(await canvasToPngBytes(await placementPng(art, p, 600, p.opacity)), 600);
      cache.set(key, png);
    }
    items.push({ page: p.page, png, x: p.x, y: p.y, w: p.w, h: p.h, rotation: p.rotation });
  }
  const out = doc.kind === 'docx' ? await addDocxSeals(doc.bytes, items, doc.pagePoints, header)
    : doc.kind === 'xlsx' ? await addXlsxSeals(doc.bytes, items, doc.sheets)
    : await addPptxSeals(doc.bytes, items, doc.slides);
  return new Blob([out as BlobPart], { type: OFFICE_MIME[ext(doc.name)] || OFFICE_MIME[doc.kind] });
}

/** File name for the stamped copy, keeping the original type. */
export function sealedName(doc: LoadedDoc) {
  const e = doc.kind === 'pdf' ? 'pdf' : doc.kind === 'image' ? (doc.mime === 'image/jpeg' ? 'jpg' : 'png') : ext(doc.name) || doc.kind;
  return `${baseName(doc.name)}-sealed.${e}`;
}

/** Short label for the download button. */
export const KIND_LABEL: Record<LoadedDoc['kind'], string> = { pdf: 'PDF', image: 'image', docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' };

/** Seal alone as a transparent PNG, `widthMm` wide at 600 DPI. */
export async function exportSealPng(design: SealDesign, colour: string, opacity: number, rotation: number, widthMm: number): Promise<Blob> {
  const svg = buildSealSvg(design, { colour, opacity, rotation, idPrefix: 'download' });
  const wPx = ptToPixels((widthMm * 72) / 25.4);
  const canvas = await svgToCanvas(svg, wPx, wPx * sealAspect(design));
  // Tagged as 600 DPI so Word/Excel insert it at its real size
  const png = setPngDpi(await canvasToPngBytes(canvas), 600);
  return new Blob([png as BlobPart], { type: 'image/png' });
}

/** Company header alone as a PNG, `widthMm` wide at 600 DPI (inserts at that width in Word). */
export async function exportHeaderPng(letterhead: LetterheadDesign, widthMm: number): Promise<Blob> {
  const wPx = ptToPixels((widthMm * 72) / 25.4);
  const canvas = await svgToCanvas(buildLetterheadSvg(letterhead), wPx, Math.round(wPx * letterheadAspect(letterhead)));
  const png = setPngDpi(await canvasToPngBytes(canvas), 600);
  return new Blob([png as BlobPart], { type: 'image/png' });
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'document';
