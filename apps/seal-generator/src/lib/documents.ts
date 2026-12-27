/**
 * Loading documents (PDF via PDF.js, PNG/JPG as images) and exporting them with seals
 * (PDF via pdf-lib, images via canvas). Everything stays in the browser.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { BlendMode, PDFDocument, degrees } from 'pdf-lib';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { buildSealSvg, sealAspect, type SealDesign } from './seal';
import { displaySize, placementToPdfDraw, type PageBox, type Placement } from './coords';
import { canvasToBlob, canvasToPngBytes, loadImage, ptToPixels, setPngDpi, svgToCanvas } from './raster';
import { pxToPt } from './units';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PageInfo {
  /** Displayed size in points (after the page's /Rotate) */
  width: number;
  height: number;
  box: PageBox;
}

export type LoadedDoc =
  | { kind: 'pdf'; name: string; bytes: Uint8Array; pdf: PDFDocumentProxy; pages: PageInfo[] }
  | { kind: 'image'; name: string; mime: string; url: string; img: HTMLImageElement; pages: PageInfo[] };

export const ACCEPTED = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
const MAX_BYTES = 80 * 1024 * 1024;

export async function loadDocument(file: File): Promise<LoadedDoc> {
  if (file.size > MAX_BYTES) throw new Error('The file is larger than 80 MB');
  const name = file.name;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(name);
  const isImage = /^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(name);
  if (isPdf) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pdf: PDFDocumentProxy;
    try {
      // PDF.js takes ownership of the buffer it is given, so pass a copy
      pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise;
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
    return { kind: 'image', name, mime: /png/i.test(file.type) || /\.png$/i.test(name) ? 'image/png' : 'image/jpeg', url, img,
      pages: [{ width: w, height: h, box: { x0: 0, y0: 0, width: w, height: h, rotation: 0 } }] };
  }
  throw new Error('Please choose a PDF, PNG or JPG file');
}

export function closeDocument(doc: LoadedDoc | null) {
  if (!doc) return;
  if (doc.kind === 'pdf') doc.pdf.loadingTask.destroy().catch(() => {});
  else URL.revokeObjectURL(doc.url);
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

/** Seal PNG for one placement, rendered for print quality. */
async function sealPng(design: SealDesign, p: Placement, dpi = 600) {
  // Rotation is applied when drawing (PDF) or on the canvas (images), not in the SVG
  const svg = buildSealSvg(design, { colour: p.colour, opacity: 1, idPrefix: `s${p.id}` });
  const pw = ptToPixels(p.w, dpi);
  const ph = Math.round(pw * (p.h / p.w));
  return svgToCanvas(svg, pw, ph);
}

/** A copy of the PDF with every seal drawn on its page. Original content is untouched. */
export async function exportPdf(doc: Extract<LoadedDoc, { kind: 'pdf' }>, design: SealDesign, placements: Placement[]): Promise<Uint8Array> {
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
    const key = `${p.colour}|${Math.round(p.w)}|${Math.round(p.h)}`;
    let image = cache.get(key);
    if (!image) {
      image = await out.embedPng(await canvasToPngBytes(await sealPng(design, p)));
      cache.set(key, image);
    }
    const draw = placementToPdfDraw(info.box, p);
    // Multiply: the seal darkens what is under it, like real ink, instead of covering it
    page.drawImage(image, { x: draw.x, y: draw.y, width: draw.width, height: draw.height, rotate: degrees(draw.rotateDeg), opacity: p.opacity, blendMode: BlendMode.Multiply });
  }
  return out.save();
}

/** The image with the seals drawn on it, at its full original resolution. */
export async function exportImage(doc: Extract<LoadedDoc, { kind: 'image' }>, design: SealDesign, placements: Placement[]): Promise<Blob> {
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
    const seal = await sealPng(design, p, Math.max(300, (pxPerPt * 72) * 2));
    ctx.save();
    ctx.globalAlpha = p.opacity;
    ctx.globalCompositeOperation = 'multiply'; // like real ink
    ctx.translate((p.x + p.w / 2) * pxPerPt, (p.y + p.h / 2) * pxPerPt);
    ctx.rotate((p.rotation * Math.PI) / 180);
    ctx.drawImage(seal, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  return canvasToBlob(canvas, doc.mime, doc.mime === 'image/jpeg' ? 0.95 : undefined);
}

/** Seal alone as a transparent PNG, `widthMm` wide at 600 DPI. */
export async function exportSealPng(design: SealDesign, colour: string, opacity: number, rotation: number, widthMm: number): Promise<Blob> {
  const svg = buildSealSvg(design, { colour, opacity, rotation, idPrefix: 'download' });
  const wPx = ptToPixels((widthMm * 72) / 25.4);
  const canvas = await svgToCanvas(svg, wPx, wPx * sealAspect(design));
  // Tagged as 600 DPI so Word/Excel insert it at its real size
  const png = setPngDpi(await canvasToPngBytes(canvas), 600);
  return new Blob([png as BlobPart], { type: 'image/png' });
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'document';
