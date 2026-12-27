/**
 * Coordinates.
 *
 * In the editor a seal is stored in "display" coordinates: points (1/72 in) from the top-left
 * of the page as it is shown, after the page's own /Rotate is applied, y pointing down.
 *
 * PDF drawing uses the unrotated page space: origin at the crop box's bottom-left, y pointing up.
 * These helpers convert between the two for /Rotate 0, 90, 180 and 270.
 */
import { clamp } from './units';

export interface PageBox {
  /** Unrotated crop box: left, bottom, width, height in points */
  x0: number;
  y0: number;
  width: number;
  height: number;
  /** The page's /Rotate (0, 90, 180, 270) */
  rotation: number;
}

export interface Placement {
  id: string;
  page: number; // 0-based
  /** Top-left of the seal box, display points */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise as seen on screen */
  rotation: number;
  opacity: number; // 0-1
  colour: string;
  /** 'header' = the company header (letterhead); otherwise a seal */
  kind?: 'header';
}

export const normRotation = (r: number) => (((Math.round(r / 90) * 90) % 360) + 360) % 360;

/** Size of the page as displayed (width/height swap for 90 and 270). */
export function displaySize(box: PageBox) {
  const r = normRotation(box.rotation);
  return r === 90 || r === 270 ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
}

/** Display point (top-left origin, y down) -> unrotated PDF point (bottom-left origin, y up). */
export function displayToPdf(box: PageBox, dx: number, dy: number) {
  const { x0, y0, width: W, height: H } = box;
  switch (normRotation(box.rotation)) {
    case 90: return { x: x0 + dy, y: y0 + dx };
    case 180: return { x: x0 + W - dx, y: y0 + dy };
    case 270: return { x: x0 + W - dy, y: y0 + H - dx };
    default: return { x: x0 + dx, y: y0 + H - dy };
  }
}

/** Inverse of displayToPdf. */
export function pdfToDisplay(box: PageBox, px: number, py: number) {
  const { x0, y0, width: W, height: H } = box;
  const u = px - x0;
  const v = py - y0;
  switch (normRotation(box.rotation)) {
    case 90: return { x: v, y: u };
    case 180: return { x: W - u, y: v };
    case 270: return { x: H - v, y: W - u };
    default: return { x: u, y: H - v };
  }
}

/**
 * Where pdf-lib must draw the seal image so it lands exactly where it was shown.
 * pdf-lib rotates an image counter-clockwise about its bottom-left corner.
 */
export function placementToPdfDraw(box: PageBox, p: Pick<Placement, 'x' | 'y' | 'w' | 'h' | 'rotation'>) {
  const centre = displayToPdf(box, p.x + p.w / 2, p.y + p.h / 2);
  // Clockwise on screen, on a page shown turned clockwise by R -> counter-clockwise (R - rotation) in PDF space
  const angleDeg = normDeg(normRotation(box.rotation) - p.rotation);
  const a = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const hw = p.w / 2;
  const hh = p.h / 2;
  return {
    x: centre.x - (hw * cos - hh * sin),
    y: centre.y - (hw * sin + hh * cos),
    width: p.w,
    height: p.h,
    rotateDeg: angleDeg,
  };
}

export const normDeg = (d: number) => ((d % 360) + 360) % 360;

/** Keeps the seal box inside the page. */
export function clampToPage(p: Placement, page: { width: number; height: number }): Placement {
  const w = Math.min(p.w, page.width);
  const h = Math.min(p.h, page.height);
  return { ...p, w, h, x: clamp(p.x, 0, page.width - w), y: clamp(p.y, 0, page.height - h) };
}
