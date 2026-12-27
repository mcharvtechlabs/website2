# Seal Generator

Company seal and document stamp editor for MCHARV TECHLABS PRIVATE LIMITED. It is built with React, Vite, TypeScript and Tailwind, uses PDF.js to show documents and pdf-lib to export them, and draws seals as SVG.

Everything happens in the browser. Documents are never uploaded. Only the seal design is kept in `localStorage`, under the key `mcharv-seal-generator:v1`, and only when you press **Save design**.

## Features

- **Seal types:**
  - round company seal;
  - round director seal;
  - oval company seal;
  - "For company" signatory stamp;
  - director signatory stamp;
  - company name stamp (with a CIN or GSTIN line).
- **Seal design:**
  - text, font, weight, text size and how far the text spreads around the ring;
  - border thickness, ring sizes, stars and a logo;
  - black, blue or red ink;
  - two styles: real rubber stamp (uneven ink, rough edges) or clean digital.
- **Company header (letterhead):** logo (the company logo is built in), name, tagline, address, phone, email, website, CIN and GSTIN, in a classic, centred or banner layout with your own colours. Insert it at the top of one page or every page, then move or resize it like a seal. In Word files it goes into Word's own page header (every page, or the first page only), so the text moves down to make room. You can also download it as a PNG, 180 mm wide, to paste into a Word header yourself.
- **Documents:** open a PDF, a Word (.docx), Excel (.xlsx, .xlsm) or PowerPoint (.pptx) file, or an image (PNG, JPG, WebP, GIF, BMP). Old .doc, .xls and .ppt files must be saved as the new format (or as PDF) first. Place as many seals as you need on any page.
  - With the mouse: drag to move, use the corner handles to resize and the top handle to rotate (Shift snaps to 15°).
  - With the keyboard: arrow keys move a seal 0.5 mm, or 5 mm with Shift. Delete removes it, Ctrl+D duplicates it, and Ctrl+Z / Ctrl+Y undo and redo.
  - Exact position and size in mm, aspect lock, size from 15 to 100 mm (40 mm by default), opacity, and "same seal on all pages".
- **Export:**
  - **PDF:** the original PDF with the seals added. Text, links and page rotation are kept, and the seal blends with the page (multiply), like ink.
  - **PNG or JPG:** the stamped image at its full original resolution. JPGs stay JPG; other image types are saved as PNG.
  - **Word, Excel and PowerPoint:** the same file with the seal added as a picture (600 DPI) at the chosen spot. You can still move it in Office.
    - Word: the seal is placed from the page corner on the chosen page, behind the text, like ink under a signature. The preview lays out pages like Word did when the file was last saved, but text may flow slightly differently.
    - Excel: the seal is attached to the cell under it. Column widths in the preview assume the standard 11 pt Calibri, so positions can differ by a millimetre or two.
    - PowerPoint: exact position on the slide. The preview shows text and pictures only, not themes or backgrounds.
  - **Seal PNG:** 600 DPI and tagged with its real size, so Word, Excel and PowerPoint insert it at the chosen size in mm.
  - **Seal SVG:** sized in mm.

## Run, test, build

```bash
cd apps/seal-generator
npm install
npm run dev        # http://localhost:5173/apps/seal-generator/
npm test           # unit tests (vitest)
npm run build      # type-check, then build into dist/
```

The website serves `dist/` at `/apps/seal-generator/` (see `server/app.js`). The admin panel opens it as an app. `dist/` is committed so the hosting needs no build step: **run `npm run build` and commit `dist/` after every change.**

## Layout

| Path | What it does |
| --- | --- |
| `src/lib/seal.ts` | Seal templates and the SVG drawing |
| `src/lib/letterhead.ts` | Company header design and drawing (default company details and logo) |
| `src/lib/coords.ts` | Page coordinates: screen (y down, rotated page) ↔ PDF (y up, unrotated) for /Rotate 0/90/180/270 |
| `src/lib/documents.ts` | Opening PDFs and images, rendering pages, exporting |
| `src/lib/office.ts` | Reading Word/Excel/PowerPoint files and adding seals to them |
| `src/lib/raster.ts` | SVG to PNG, and the PNG size tag (pHYs) |
| `src/lib/history.ts` | Undo and redo |
| `src/lib/storage.ts` | Saved seal design (settings only) |
| `src/components/` | Panels, the document view, the draggable seal and the preview |
| `tests/` | Unit tests |
