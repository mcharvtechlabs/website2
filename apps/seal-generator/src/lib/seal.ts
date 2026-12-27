/**
 * Company seals and stamps as SVG.
 *
 * Each seal is drawn 1000 units wide (height depends on the shape) and scaled when used,
 * so it stays sharp at any size. The background is transparent and every element uses
 * one colour, so switching colour never needs the seal to be recreated.
 */

export const SEAL_COLOURS = [
  { name: 'Black', value: '#000000' },
  { name: 'Blue', value: '#0000FF' },
  { name: 'Red', value: '#FF0000' },
] as const;

export const FONT_OPTIONS = [
  { name: 'Classic serif', value: "'Times New Roman', Times, serif" },
  { name: 'Modern sans', value: 'Arial, Helvetica, sans-serif' },
  { name: 'Condensed', value: "'Arial Narrow', 'Roboto Condensed', Arial, sans-serif" },
  { name: 'Georgia', value: 'Georgia, serif' },
  { name: 'Typewriter', value: "'Courier New', Courier, monospace" },
] as const;

export type SealStyle = 'clean' | 'rubber';
export type SealShape = 'round' | 'oval' | 'rect';

export interface SealDesign {
  template: string;
  shape: SealShape;
  companyName: string;
  fontFamily: string;
  /** Size of the main text, in seal units (seal is 1000 wide) */
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  /** Thickness of the outer border, in seal units */
  borderThickness: number;
  /** Outer circle/oval size as a percentage of the seal box (60-100) */
  outerDiameter: number;
  /** Inner circle/oval size as a percentage of the seal box */
  innerDiameter: number;
  /** How much of the ring the company name covers, in percent */
  textSpacing: number;
  showCentreText: boolean;
  centreText: string;
  centreFontSize: number;
  /** Round/oval: text along the bottom of the ring (e.g. a city or DIRECTOR) */
  bottomText: string;
  showStar: boolean;
  /** Rectangle stamps: "For <company>" line, signatory name and role */
  prefixFor: boolean;
  signatoryName: string;
  signatoryRole: string;
  showSignatureSpace: boolean;
  /** Rectangle company stamp: small line under the name (CIN, address) */
  subText: string;
  /** Optional logo (data URL) in the centre */
  logo: string | null;
  tintLogo: boolean;
  style: SealStyle;
}

const BASE: SealDesign = {
  template: 'company-round',
  shape: 'round',
  companyName: 'MCHARV TECHLABS PRIVATE LIMITED',
  fontFamily: FONT_OPTIONS[0].value,
  fontSize: 78,
  fontWeight: 'bold',
  borderThickness: 14,
  outerDiameter: 98,
  innerDiameter: 52,
  textSpacing: 88,
  showCentreText: true,
  centreText: 'AUTHORISED SEAL',
  centreFontSize: 62,
  bottomText: '',
  showStar: true,
  prefixFor: true,
  signatoryName: '',
  signatoryRole: 'Authorised Signatory',
  showSignatureSpace: true,
  subText: '',
  logo: null,
  tintLogo: true,
  style: 'rubber',
};

/** Ready-made seal types. Choosing one keeps the company name and logo. */
export const SEAL_TEMPLATES: { id: string; name: string; description: string; design: Partial<SealDesign> }[] = [
  { id: 'company-round', name: 'Company seal (round)', description: 'Name around the ring, AUTHORISED SEAL in the centre',
    design: { shape: 'round', centreText: 'AUTHORISED SEAL', showCentreText: true, bottomText: '', showStar: true, textSpacing: 88 } },
  { id: 'director-round', name: 'Director seal (round)', description: 'Name around the ring, DIRECTOR in the centre',
    design: { shape: 'round', centreText: 'DIRECTOR', showCentreText: true, bottomText: '', showStar: true, textSpacing: 88, centreFontSize: 70 } },
  { id: 'company-oval', name: 'Company seal (oval)', description: 'Name along the top, optional text along the bottom',
    design: { shape: 'oval', centreText: 'COMPANY SEAL', showCentreText: true, bottomText: 'INDIA', showStar: true, fontSize: 64, innerDiameter: 50, centreFontSize: 58 } },
  { id: 'for-company', name: '"For Company" signatory stamp', description: 'For <company>, space to sign, Authorised Signatory',
    design: { shape: 'rect', prefixFor: true, signatoryRole: 'Authorised Signatory', signatoryName: '', showSignatureSpace: true, fontSize: 52, borderThickness: 8 } },
  { id: 'director-stamp', name: 'Director signatory stamp', description: 'For <company>, space to sign, Director',
    design: { shape: 'rect', prefixFor: true, signatoryRole: 'Director', signatoryName: '', showSignatureSpace: true, fontSize: 52, borderThickness: 8 } },
  { id: 'name-stamp', name: 'Company name stamp', description: 'Company name with a CIN or address line',
    design: { shape: 'rect', prefixFor: false, signatoryRole: '', signatoryName: '', showSignatureSpace: false, subText: 'CIN: ', fontSize: 70, borderThickness: 10 } },
];

export const DEFAULT_DESIGN: SealDesign = { ...BASE };

export function applyTemplate(current: SealDesign, templateId: string): SealDesign {
  const t = SEAL_TEMPLATES.find((x) => x.id === templateId);
  if (!t) return current;
  return { ...BASE, ...t.design, template: t.id, companyName: current.companyName, logo: current.logo, tintLogo: current.tintLogo,
    fontFamily: current.fontFamily, style: current.style };
}

/** Height of the seal box when it is 1000 wide. */
export function sealAspect(d: Pick<SealDesign, 'shape' | 'signatoryName' | 'showSignatureSpace' | 'subText' | 'prefixFor'>): number {
  if (d.shape === 'round') return 1;
  if (d.shape === 'oval') return 0.66;
  // rectangle: taller when there is a signature space and a name line
  if (!d.showSignatureSpace) return d.subText.trim() ? 0.36 : 0.3;
  return d.signatoryName.trim() ? 0.6 : 0.52;
}

export interface SealRenderOptions {
  colour: string;
  /** 0-1, applied to the whole seal */
  opacity?: number;
  /** Degrees clockwise */
  rotation?: number;
  /** Unique prefix for SVG ids, needed when several seals share one page */
  idPrefix?: string;
}

export const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] as string));

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Rough text width: average glyph is ~0.62 em for capitals in these fonts. */
/** Rough text width: capitals are wider than small letters, spaces narrower */
const textWidth = (s: string, size: number) =>
  [...s].reduce((w, c) => w + (c === ' ' ? 0.3 : /[A-Z0-9&@WM]/.test(c) ? 0.74 : 0.52), 0) * size;

/** Splits the centre text into at most 3 lines of similar length. */
export function wrapCentreText(text: string, maxChars = 12): string[] {
  // "|" forces a new line; otherwise words wrap at maxChars
  const lines: string[] = [];
  for (const part of text.split('|')) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    let cur = '';
    for (const w of words) {
      if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) lines.push(cur);
  }
  return lines.slice(0, 3);
}

/** Geometry of the round seal, shared with the tests. */
export function sealGeometry(d: SealDesign) {
  const C = 500;
  const border = clamp(d.borderThickness, 2, 40);
  const rOuter = (clamp(d.outerDiameter, 60, 100) / 100) * C - border / 2;
  const rSecond = rOuter - border * 1.9; // second line of the double border
  const rInner = clamp((d.innerDiameter / 100) * C, 120, rSecond - 60);
  const fontSize = clamp(d.fontSize, 30, 140);
  // Text sits between the double border and the inner circle; glyphs grow outwards from the baseline
  const ringOuter = rSecond - border / 2;
  const ringInner = rInner + border * 0.35;
  const capHeight = fontSize * 0.72;
  const rText = Math.max(ringInner + 8, (ringOuter + ringInner) / 2 - capHeight / 2);
  return { border, rOuter, rSecond, rInner, rText, fontSize };
}

const star = (cx: number, cy: number, s: number, colour: string) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? s * 0.42 : s;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${pts}" fill="${colour}"/>`;
};

/** Logo and/or centre text inside a circle or oval of half-width rx, half-height ry. */
function centreBlock(d: SealDesign, id: string, colour: string, cx: number, cy: number, rx: number, ry: number): string {
  const parts: string[] = [];
  const lines = d.showCentreText ? wrapCentreText(d.centreText, d.shape === 'oval' ? 16 : 12) : [];
  const hasLogo = !!d.logo;
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const fit = Math.min(clamp(d.centreFontSize, 24, 120), (rx * 1.6) / (longest * 0.62), (ry * 1.5) / Math.max(1, lines.length * 1.15));
  const lh = fit * 1.15;
  const logoSize = hasLogo ? Math.min(rx, ry) * (lines.length ? 0.85 : 1.3) : 0;
  const gap = hasLogo && lines.length ? fit * 0.25 : 0;
  let y = cy - (logoSize + gap + lines.length * lh) / 2;
  if (hasLogo) {
    parts.push(`<image href="${escapeXml(d.logo as string)}" x="${cx - logoSize / 2}" y="${y}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet"${d.tintLogo ? ` filter="url(#${id}-tint)"` : ''}/>`);
    y += logoSize + gap;
  }
  lines.forEach((l, i) => {
    parts.push(`<text x="${cx}" y="${(y + lh * (i + 0.78)).toFixed(1)}" text-anchor="middle" font-family="${escapeXml(d.fontFamily)}" font-size="${fit.toFixed(1)}" font-weight="${d.fontWeight}" fill="${colour}">${escapeXml(l)}</text>`);
  });
  return parts.join('');
}

function roundSeal(d: SealDesign, id: string, colour: string): string {
  const C = 500;
  const { border, rOuter, rSecond, rInner, rText, fontSize } = sealGeometry(d);
  const font = `font-family="${escapeXml(d.fontFamily)}" font-weight="${d.fontWeight}" fill="${colour}"`;
  const name = d.companyName.trim().toUpperCase() || ' ';
  const bottom = d.bottomText.trim().toUpperCase();
  const circumference = 2 * Math.PI * rText;
  // With bottom text, the name takes the top arc only
  const spread = clamp(d.textSpacing, 30, 98) / 100 * (bottom ? 0.56 : d.showStar ? 0.97 : 1);
  const ring = `M ${C} ${C + rText} A ${rText} ${rText} 0 1 1 ${C} ${C - rText} A ${rText} ${rText} 0 1 1 ${C} ${C + rText}`;
  const parts = [
    `<circle cx="${C}" cy="${C}" r="${rOuter}" fill="none" stroke="${colour}" stroke-width="${border}"/>`,
    `<circle cx="${C}" cy="${C}" r="${rSecond}" fill="none" stroke="${colour}" stroke-width="${border * 0.45}"/>`,
    `<circle cx="${C}" cy="${C}" r="${rInner}" fill="none" stroke="${colour}" stroke-width="${border * 0.6}"/>`,
    `<path id="${id}-ring" d="${ring}" fill="none"/>`,
    arcText(`${id}-ring`, name, fontSize, circumference * spread, font),
  ];
  if (bottom) {
    // Reads left to right along the bottom; glyphs grow inwards, so the baseline sits further out
    const rb = rText + fontSize * 0.72;
    parts.push(`<path id="${id}-bottom" d="M ${C - rb} ${C} A ${rb} ${rb} 0 0 0 ${C + rb} ${C}" fill="none"/>`);
    const bl = Math.min(textWidth(bottom, fontSize), Math.PI * rb * 0.5);
    parts.push(`<text font-size="${fontSize}" ${font}><textPath href="#${id}-bottom" startOffset="50%" text-anchor="middle" textLength="${bl.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${escapeXml(bottom)}</textPath></text>`);
    if (d.showStar) { // stars between the name and the bottom text, left and right
      const rs = rText + fontSize * 0.36;
      for (const a of [Math.PI * 0.86, Math.PI * 0.14]) parts.push(star(C + rs * Math.cos(a), C + rs * Math.sin(a), fontSize * 0.36, colour));
    }
  } else if (d.showStar) {
    parts.push(star(C, C + rText + fontSize * 0.36, fontSize * 0.42, colour));
  }
  parts.push(centreBlock(d, id, colour, C, C, rInner, rInner));
  return parts.join('');
}

function ovalSeal(d: SealDesign, id: string, colour: string, H: number): string {
  const cx = 500, cy = H / 2;
  const border = clamp(d.borderThickness, 2, 40);
  const k = clamp(d.outerDiameter, 60, 100) / 100;
  const ax = 500 * k - border / 2, ay = cy * k - border / 2;
  const gap = border * 1.9;
  const bx = ax - gap, by = ay - gap;
  const fontSize = clamp(d.fontSize, 30, 120);
  const inner = clamp(d.innerDiameter, 30, 70) / 100;
  const ix = Math.min(500 * inner * 1.15, bx - fontSize * 1.4), iy = Math.min(cy * inner, by - fontSize * 1.4);
  const font = `font-family="${escapeXml(d.fontFamily)}" font-weight="${d.fontWeight}" fill="${colour}"`;
  // Text baselines: top arc (glyphs outward), bottom arc (glyphs inward)
  const tx = (bx + ix) / 2 - fontSize * 0.36, ty = (by + iy) / 2 - fontSize * 0.36;
  const bxb = tx + fontSize * 0.72, byb = ty + fontSize * 0.72;
  const name = d.companyName.trim().toUpperCase() || ' ';
  const bottom = d.bottomText.trim().toUpperCase();
  // Ellipse half-perimeter (Ramanujan)
  const halfPerim = (a: number, b: number) => (Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))) / 2;
  const spread = clamp(d.textSpacing, 30, 98) / 100;
  const parts = [
    `<ellipse cx="${cx}" cy="${cy}" rx="${ax}" ry="${ay}" fill="none" stroke="${colour}" stroke-width="${border}"/>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${bx}" ry="${by}" fill="none" stroke="${colour}" stroke-width="${border * 0.45}"/>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${ix}" ry="${iy}" fill="none" stroke="${colour}" stroke-width="${border * 0.6}"/>`,
    `<path id="${id}-top" d="M ${cx - tx} ${cy} A ${tx} ${ty} 0 0 1 ${cx + tx} ${cy}" fill="none"/>`,
    arcText(`${id}-top`, name, fontSize, halfPerim(tx, ty) * spread, font),
  ];
  if (bottom) {
    parts.push(`<path id="${id}-bottom" d="M ${cx - bxb} ${cy} A ${bxb} ${byb} 0 0 0 ${cx + bxb} ${cy}" fill="none"/>`);
    const bl = Math.min(textWidth(bottom, fontSize), halfPerim(bxb, byb) * 0.6);
    parts.push(`<text font-size="${fontSize}" ${font}><textPath href="#${id}-bottom" startOffset="50%" text-anchor="middle" textLength="${bl.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${escapeXml(bottom)}</textPath></text>`);
  }
  if (d.showStar) {
    const sx = (bx + ix) / 2;
    parts.push(star(cx - sx, cy, fontSize * 0.34, colour), star(cx + sx, cy, fontSize * 0.34, colour));
  }
  parts.push(centreBlock(d, id, colour, cx, cy, ix, iy));
  return parts.join('');
}

/**
 * Text along an arc: spread over `length`, shrinking the font when the text is too long for it
 * (squeezing letters closer would make them overlap and run backwards).
 */
function arcText(pathId: string, text: string, size: number, length: number, font: string, adjust = 'spacing'): string {
  const natural = textWidth(text, size);
  const fs = natural > length * 0.98 ? (size * length * 0.98) / natural : size;
  return `<text font-size="${fs.toFixed(1)}" ${font}><textPath href="#${pathId}" startOffset="50%" text-anchor="middle" textLength="${length.toFixed(1)}" lengthAdjust="${adjust}">${escapeXml(text)}</textPath></text>`;
}

/** Fits one line of text to a width by shrinking the font if needed. */
function fittedLine(text: string, x: number, y: number, maxW: number, size: number, font: string, weight = 'bold'): string {
  const s = Math.min(size, (size * maxW) / Math.max(1, textWidth(text, size)));
  return `<text x="${x}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${s.toFixed(1)}" ${font} font-weight="${weight}">${escapeXml(text)}</text>`;
}

function rectStamp(d: SealDesign, colour: string, H: number): string {
  const border = clamp(d.borderThickness, 2, 30);
  const pad = border * 2.2;
  const fontSize = clamp(d.fontSize, 28, 110);
  const font = `font-family="${escapeXml(d.fontFamily)}" fill="${colour}"`;
  const innerW = 1000 - 2 * pad - 2 * border;
  const parts = [
    `<rect x="${border / 2}" y="${border / 2}" width="${1000 - border}" height="${H - border}" rx="${border * 2}" fill="none" stroke="${colour}" stroke-width="${border}"/>`,
    `<rect x="${border * 2}" y="${border * 2}" width="${1000 - border * 4}" height="${H - border * 4}" rx="${border}" fill="none" stroke="${colour}" stroke-width="${border * 0.4}"/>`,
  ];
  const name = d.companyName.trim().toUpperCase() || ' ';
  if (!d.showSignatureSpace) {
    // Company name stamp: name (one or two lines) and a small line under it
    const sub = d.subText.trim();
    const nameLines = textWidth(name, fontSize) > innerW && name.includes(' ') ? splitInTwo(name) : [name];
    const lh = fontSize * 1.1;
    const block = nameLines.length * lh + (sub ? fontSize * 0.75 : 0);
    let y = H / 2 - block / 2 + fontSize * 0.8;
    for (const l of nameLines) { parts.push(fittedLine(l, 500, y, innerW, fontSize, font)); y += lh; }
    if (sub) parts.push(fittedLine(sub, 500, y - lh + fontSize * 0.95, innerW, fontSize * 0.5, font, 'normal'));
    return parts.join('');
  }
  // Signatory stamp: For <company> / space to sign / name / role
  const top = (d.prefixFor ? 'For ' : '') + name;
  parts.push(fittedLine(top, 500, border * 2 + pad + fontSize * 0.8, innerW, fontSize, font));
  const role = d.signatoryRole.trim();
  const person = d.signatoryName.trim();
  let y = H - border * 2 - pad;
  if (role) { parts.push(fittedLine(role, 500, y, innerW, fontSize * 0.85, font)); y -= fontSize * 1.05; }
  if (person) parts.push(fittedLine(person, 500, y, innerW, fontSize * 0.8, font, 'normal'));
  return parts.join('');
}

function splitInTwo(s: string): string[] {
  const words = s.split(' ');
  let best = [s, ''];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) { bestDiff = diff; best = [a, b]; }
  }
  return best.filter(Boolean);
}

export function buildSealSvg(d: SealDesign, o: SealRenderOptions): string {
  const id = (o.idPrefix || 'seal').replace(/[^a-zA-Z0-9_-]/g, '');
  const colour = /^#[0-9a-fA-F]{6}$/.test(o.colour) ? o.colour : '#000000';
  const opacity = clamp(o.opacity ?? 1, 0, 1);
  const rotation = o.rotation ?? 0;
  const H = Math.round(1000 * sealAspect(d));
  const body = d.shape === 'oval' ? ovalSeal(d, id, colour, H) : d.shape === 'rect' ? rectStamp(d, colour, H) : roundSeal(d, id, colour);

  const defs = [
    `<filter id="${id}-tint" color-interpolation-filters="sRGB"><feFlood flood-color="${colour}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`,
    d.style === 'rubber'
      // Real ink: tiny worn spots, uneven ink density across the stamp, slightly irregular edges
      ? `<filter id="${id}-rubber" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">`
        // Small voids where the rubber didn't pick up ink (only the darkest noise peaks)
        + `<feTurbulence type="fractalNoise" baseFrequency="0.32" numOctaves="2" seed="4" result="grain"/>`
        + `<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 5.6" result="spots"/>`
        // Uneven pressure: large soft areas a little lighter
        + `<feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="2" seed="11" result="cloud"/>`
        + `<feColorMatrix in="cloud" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.4 0.25" result="density"/>`
        + `<feComposite in="SourceGraphic" in2="spots" operator="in" result="worn"/>`
        + `<feComposite in="worn" in2="density" operator="in" result="inked"/>`
        // Slightly rough edges, as ink spreads into paper
        + `<feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="9" result="warp"/>`
        + `<feDisplacementMap in="inked" in2="warp" scale="3" xChannelSelector="R" yChannelSelector="G"/></filter>`
      : '',
  ].join('');
  const transform = rotation ? ` transform="rotate(${rotation} 500 ${H / 2})"` : '';
  const filter = d.style === 'rubber' ? ` filter="url(#${id}-rubber)"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 ${H}" width="1000" height="${H}">`
    + `<defs>${defs}</defs>`
    + `<g opacity="${opacity}"${transform}><g${filter}>${body}</g></g></svg>`;
}

export const svgToDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
