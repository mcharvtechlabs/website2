import { describe, expect, it } from 'vitest';
import { applyTemplate, buildSealSvg, DEFAULT_DESIGN, escapeXml, SEAL_TEMPLATES, sealAspect, wrapCentreText } from '../src/lib/seal';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

describe('seal SVG', () => {
  it.each(SEAL_TEMPLATES.map((t) => t.id))('template %s gives valid SVG with the company name', (id) => {
    const d = applyTemplate(DEFAULT_DESIGN, id);
    for (const style of ['clean', 'rubber'] as const) {
      const svg = buildSealSvg({ ...d, style }, { colour: '#FF0000', idPrefix: 't' });
      const doc = parse(svg);
      expect(doc.getElementsByTagName('parsererror').length).toBe(0);
      expect(svg).toContain('MCHARV TECHLABS');
      expect(svg.toUpperCase()).toContain('#FF0000');
    }
  });

  it('escapes text so names with & or < cannot break the SVG', () => {
    const svg = buildSealSvg({ ...DEFAULT_DESIGN, companyName: 'A & B <Ltd> "x"' }, { colour: '#000000' });
    expect(parse(svg).getElementsByTagName('parsererror').length).toBe(0);
    expect(escapeXml('<&>"\'')).toBe('&lt;&amp;&gt;&quot;&apos;');
  });

  it('keeps ids apart so several seals can sit on one page', () => {
    const a = buildSealSvg(DEFAULT_DESIGN, { colour: '#000000', idPrefix: 'one' });
    const b = buildSealSvg(DEFAULT_DESIGN, { colour: '#000000', idPrefix: 'two' });
    const ids = (s: string) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids(a).filter((x) => ids(b).includes(x))).toEqual([]);
  });

  it('round seals are square, oval and rectangle stamps are wider than tall', () => {
    expect(sealAspect(applyTemplate(DEFAULT_DESIGN, 'company-round'))).toBe(1);
    expect(sealAspect(applyTemplate(DEFAULT_DESIGN, 'company-oval'))).toBeLessThan(1);
    expect(sealAspect(applyTemplate(DEFAULT_DESIGN, 'for-company'))).toBeLessThan(1);
  });

  it('applying a template keeps the company name', () => {
    const d = applyTemplate({ ...DEFAULT_DESIGN, companyName: 'ACME LTD' }, 'director-stamp');
    expect(d.companyName).toBe('ACME LTD');
    expect(d.signatoryRole).toBe('Director');
    expect(d.template).toBe('director-stamp');
  });
});

describe('wrapCentreText', () => {
  it('wraps words and honours | as a line break', () => {
    expect(wrapCentreText('AUTHORISED SEAL')).toEqual(['AUTHORISED', 'SEAL']);
    expect(wrapCentreText('A|B C')).toEqual(['A', 'B C']);
    expect(wrapCentreText('one two three four five six seven', 5).length).toBe(3);
  });
});

import { buildLetterheadSvg, DEFAULT_LETTERHEAD, detailLines, letterheadAspect } from '../src/lib/letterhead';

describe('company header', () => {
  it.each(['classic', 'centred', 'banner'] as const)('%s layout is valid SVG with the company details', (layout) => {
    const d = { ...DEFAULT_LETTERHEAD, layout };
    const svg = buildLetterheadSvg(d);
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').getElementsByTagName('parsererror').length).toBe(0);
    expect(svg).toContain('MCHARV TECHLABS PRIVATE LIMITED');
    expect(svg).toContain('CIN: U82099KA2023PTC73813');
    expect(svg).toContain('data:image/png;base64,'); // company logo built in
    expect(svg).toContain(`height="${Math.round(1000 * letterheadAspect(d))}"`);
  });
  it('leaves out empty details and the logo when removed', () => {
    const d = { ...DEFAULT_LETTERHEAD, phone: '', gstin: '', cin: '', logo: null };
    expect(detailLines(d)).toEqual([DEFAULT_LETTERHEAD.address, 'info@mcharvtechlabs.com   ·   mcharvtechlabs.com']);
    expect(buildLetterheadSvg(d)).not.toContain('<image');
  });
  it('escapes text', () => {
    const svg = buildLetterheadSvg({ ...DEFAULT_LETTERHEAD, companyName: 'A & B <Ltd>' });
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').getElementsByTagName('parsererror').length).toBe(0);
  });
});
