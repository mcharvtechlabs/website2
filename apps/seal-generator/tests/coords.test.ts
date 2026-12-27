import { describe, expect, it } from 'vitest';
import { clampToPage, displaySize, displayToPdf, pdfToDisplay, placementToPdfDraw, type PageBox, type Placement } from '../src/lib/coords';

const boxes: PageBox[] = [0, 90, 180, 270].map((rotation) => ({ x0: 10, y0: 20, width: 595, height: 842, rotation }));

describe('page coordinates', () => {
  it('swaps width and height on pages turned 90 or 270 degrees', () => {
    expect(displaySize(boxes[0])).toEqual({ width: 595, height: 842 });
    expect(displaySize(boxes[1])).toEqual({ width: 842, height: 595 });
    expect(displaySize(boxes[3])).toEqual({ width: 842, height: 595 });
  });

  it.each(boxes)('display -> PDF -> display gives the same point (rotation $rotation)', (box) => {
    for (const [dx, dy] of [[0, 0], [100, 50], [300.5, 400.25]]) {
      const p = displayToPdf(box, dx, dy);
      const back = pdfToDisplay(box, p.x, p.y);
      expect(back.x).toBeCloseTo(dx, 6);
      expect(back.y).toBeCloseTo(dy, 6);
    }
  });

  it('maps the displayed top-left corner of an upright page to the top of the PDF page', () => {
    expect(displayToPdf(boxes[0], 0, 0)).toEqual({ x: 10, y: 20 + 842 });
  });
});

/** Where pdf-lib puts image corner (u, v) for drawImage({x, y, rotate}) */
function drawnCorner(d: ReturnType<typeof placementToPdfDraw>, u: number, v: number) {
  const a = (d.rotateDeg * Math.PI) / 180;
  return { x: d.x + u * Math.cos(a) - v * Math.sin(a), y: d.y + u * Math.sin(a) + v * Math.cos(a) };
}

describe('seal drawn into the PDF', () => {
  const p = { x: 120, y: 200, w: 113, h: 75, rotation: 0 };
  for (const box of boxes) {
    for (const rotation of [0, 30, 90, -45, 180]) {
      it(`lands exactly where it was shown (page ${box.rotation}°, seal ${rotation}°)`, () => {
        const d = placementToPdfDraw(box, { ...p, rotation });
        const a = (rotation * Math.PI) / 180;
        const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        // On screen (y down) the seal turns clockwise by `rotation`
        const screen = (ox: number, oy: number) => ({ x: cx + ox * Math.cos(a) - oy * Math.sin(a), y: cy + ox * Math.sin(a) + oy * Math.cos(a) });
        const corners: [number, number, { x: number; y: number }][] = [
          [0, p.h, screen(-p.w / 2, -p.h / 2)], // image top-left
          [p.w, p.h, screen(p.w / 2, -p.h / 2)], // top-right
          [0, 0, screen(-p.w / 2, p.h / 2)], // bottom-left
        ];
        for (const [u, v, want] of corners) {
          const pdf = drawnCorner(d, u, v);
          const got = pdfToDisplay(box, pdf.x, pdf.y);
          expect(got.x).toBeCloseTo(want.x, 6);
          expect(got.y).toBeCloseTo(want.y, 6);
        }
      });
    }
  }
});

describe('clampToPage', () => {
  const base: Placement = { id: 'a', page: 0, x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, colour: '#0000FF' };
  it('keeps a seal inside the page', () => {
    expect(clampToPage({ ...base, x: -20, y: 900 }, { width: 595, height: 842 })).toMatchObject({ x: 0, y: 742 });
    expect(clampToPage({ ...base, x: 560 }, { width: 595, height: 842 }).x).toBe(495);
  });
  it('shrinks a seal larger than the page', () => {
    expect(clampToPage({ ...base, w: 700 }, { width: 595, height: 842 })).toMatchObject({ x: 0, w: 595 });
  });
});
