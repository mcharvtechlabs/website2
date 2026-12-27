/**
 * Company header (letterhead): logo, name, tagline and contact details, drawn as SVG
 * 1000 units wide, so it can be placed across the top of any page like a seal.
 */
import companyLogo from '../assets/company-logo.png?inline';
import { escapeXml } from './seal';

export type LetterheadLayout = 'classic' | 'centred' | 'banner';

export interface LetterheadDesign {
  layout: LetterheadLayout;
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  cin: string;
  gstin: string;
  /** 'company' = the built-in company logo, a data URL for an uploaded one, or null for none */
  logo: string | null;
  font: 'modern' | 'classic' | 'condensed';
  /** Main colour (name, banner) and accent colour (tagline, rules) */
  colour: string;
  accent: string;
  showRule: boolean;
}

export const COMPANY_LOGO = companyLogo;

export const DEFAULT_LETTERHEAD: LetterheadDesign = {
  layout: 'classic',
  companyName: 'MCHARV TECHLABS PRIVATE LIMITED',
  tagline: 'Software · Cloud · Automation · IT Services',
  address: '# 53, Near Sharada School, Jayanna Layout, Attibele, Anekal, Bangalore - 562107',
  phone: '+44 7775000667',
  email: 'info@mcharvtechlabs.com',
  website: 'mcharvtechlabs.com',
  cin: 'U82099KA2023PTC73813',
  gstin: '33AARCM3890L1Z',
  logo: 'company',
  font: 'modern',
  colour: '#0C1E35',
  accent: '#D4A032',
  showRule: true,
};

export const LETTERHEAD_FONTS: Record<LetterheadDesign['font'], { name: string; family: string }> = {
  modern: { name: 'Modern', family: "'Segoe UI', Arial, Helvetica, sans-serif" },
  classic: { name: 'Classic', family: "Georgia, 'Times New Roman', serif" },
  condensed: { name: 'Condensed', family: "'Arial Narrow', 'Roboto Condensed', Arial, sans-serif" },
};

/** Height for 1000 wide, per layout */
export function letterheadAspect(d: Pick<LetterheadDesign, 'layout'>): number {
  return d.layout === 'centred' ? 0.25 : d.layout === 'banner' ? 0.19 : 0.15;
}

/** Rough text width in SVG units: capitals wider, spaces narrower; condensed fonts narrower still. */
function textWidth(s: string, size: number, font: LetterheadDesign['font'], bold = false) {
  const k = (font === 'condensed' ? 0.82 : 1) * (bold ? 1.08 : 1);
  return [...s].reduce((w, c) => w + (c === ' ' ? 0.28 : /[A-Z0-9@#&MW]/.test(c) ? 0.68 : 0.5), 0) * size * k;
}

/** A line of text that shrinks to fit `maxW`. */
function line(text: string, x: number, y: number, size: number, maxW: number, d: LetterheadDesign, o: { fill: string; weight?: string; anchor?: string; italic?: boolean; spacing?: number }) {
  if (!text.trim()) return '';
  const bold = o.weight === 'bold' || o.weight === '800';
  const s = Math.min(size, (size * maxW) / Math.max(1, textWidth(text, size, d.font, bold) + (o.spacing || 0) * text.length));
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${s.toFixed(1)}" font-family="${escapeXml(LETTERHEAD_FONTS[d.font].family)}"`
    + ` fill="${o.fill}" font-weight="${o.weight || 'normal'}"${o.italic ? ' font-style="italic"' : ''}${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}`
    + ` text-anchor="${o.anchor || 'start'}">${escapeXml(text.trim())}</text>`;
}

const logoSrc = (d: LetterheadDesign) => (d.logo === 'company' ? COMPANY_LOGO : d.logo);

/** Contact lines: address, then phone · email · website, then CIN · GSTIN */
export function detailLines(d: LetterheadDesign): string[] {
  const join = (...xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).join('   ·   ');
  return [
    d.address.trim(),
    join(d.phone && `Tel: ${d.phone}`, d.email, d.website),
    join(d.cin && `CIN: ${d.cin}`, d.gstin && `GSTIN: ${d.gstin}`),
  ].filter(Boolean);
}

export function buildLetterheadSvg(d: LetterheadDesign, o: { opacity?: number } = {}): string {
  const W = 1000;
  const H = Math.round(W * letterheadAspect(d));
  const logo = logoSrc(d);
  const details = detailLines(d);
  const muted = '#3d4756';
  const parts: string[] = [];

  if (d.layout === 'classic') {
    // Logo left, name and tagline beside it, details right-aligned, rule underneath
    const L = H - 22;
    if (logo) parts.push(`<image href="${escapeXml(logo)}" x="0" y="4" width="${L}" height="${L}" preserveAspectRatio="xMidYMid meet"/>`);
    const x = logo ? L + 18 : 0;
    const nameW = 560 - x;
    parts.push(line(d.companyName, x, 62, 44, nameW, d, { fill: d.colour, weight: 'bold' }));
    parts.push(line(d.tagline, x, 94, 21, nameW, d, { fill: d.accent, italic: true }));
    details.forEach((t, i) => parts.push(line(t, W, 38 + i * 26, 17, 420, d, { fill: muted, anchor: 'end' })));
    if (d.showRule) parts.push(`<rect x="0" y="${H - 12}" width="${W}" height="5" fill="${d.accent}"/><rect x="0" y="${H - 4}" width="${W}" height="2" fill="${d.colour}"/>`);
  } else if (d.layout === 'centred') {
    // Logo on top, everything centred
    const L = 92;
    let y = 0;
    if (logo) { parts.push(`<image href="${escapeXml(logo)}" x="${(W - L) / 2}" y="0" width="${L}" height="${L}" preserveAspectRatio="xMidYMid meet"/>`); y = L; }
    parts.push(line(d.companyName, W / 2, y + 44, 42, 940, d, { fill: d.colour, weight: 'bold', anchor: 'middle', spacing: 1.5 }));
    parts.push(line(d.tagline, W / 2, y + 72, 20, 800, d, { fill: d.accent, italic: true, anchor: 'middle' }));
    const dy = logo ? 0 : 40;
    details.forEach((t, i) => parts.push(line(t, W / 2, y + 100 + dy + i * 21, 15.5, 960, d, { fill: muted, anchor: 'middle' })));
    if (d.showRule) parts.push(`<rect x="200" y="${H - 6}" width="600" height="3" fill="${d.accent}"/>`);
  } else {
    // Banner: coloured band with logo and name, details underneath
    const band = Math.round(H * 0.64);
    parts.push(`<rect x="0" y="0" width="${W}" height="${band}" rx="6" fill="${d.colour}"/>`);
    const L = band - 20;
    if (logo) parts.push(`<circle cx="${10 + L / 2}" cy="${band / 2}" r="${L / 2 + 2}" fill="#ffffff"/><image href="${escapeXml(logo)}" x="10" y="10" width="${L}" height="${L}" preserveAspectRatio="xMidYMid meet"/>`);
    const x = logo ? L + 30 : 24;
    parts.push(line(d.companyName, x, band * 0.52, 44, W - x - 24, d, { fill: '#ffffff', weight: 'bold', spacing: 1 }));
    parts.push(line(d.tagline, x, band * 0.84, 20, W - x - 24, d, { fill: d.accent, italic: true }));
    if (d.showRule) parts.push(`<rect x="0" y="${band}" width="${W}" height="5" fill="${d.accent}"/>`);
    const rest = details.length ? details : [];
    const one = rest.join('   |   ');
    // Details on one or two lines under the band
    if (textWidth(one, 15, d.font) < W - 20) parts.push(line(one, W / 2, band + 34, 15, W - 20, d, { fill: muted, anchor: 'middle' }));
    else {
      parts.push(line(rest[0] || '', W / 2, band + 28, 15, W - 20, d, { fill: muted, anchor: 'middle' }));
      parts.push(line(rest.slice(1).join('   |   '), W / 2, band + 50, 15, W - 20, d, { fill: muted, anchor: 'middle' }));
    }
  }
  const op = o.opacity !== undefined && o.opacity < 1 ? ` opacity="${o.opacity}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><g${op}>${parts.join('')}</g></svg>`;
}
