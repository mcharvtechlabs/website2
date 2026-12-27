/** Page units are PDF points (1/72 inch) for PDFs and images alike. */
export const PT_PER_MM = 72 / 25.4;
export const mmToPt = (mm: number) => mm * PT_PER_MM;
export const ptToMm = (pt: number) => pt / PT_PER_MM;

/** Images have no physical size: treat them as 300 DPI scans, so 40 mm is 472 px. */
export const IMAGE_DPI = 300;
export const pxToPt = (px: number) => (px * 72) / IMAGE_DPI;
export const ptToPx = (pt: number) => (pt * IMAGE_DPI) / 72;

export const SEAL_MM = { default: 40, min: 15, max: 100 } as const;

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;
