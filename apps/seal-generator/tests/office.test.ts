import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { addDocxSeals, addPptxSeals, addXlsxSeals, docxPoints, docxWithMarks, excelColPt, NS, parseXml, readXlsx, resolvePath, type SealItem } from '../src/lib/office';

const CT = `<?xml version="1.0"?><Types xmlns="${NS.ct}"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>`;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const item = (page: number, extra: Partial<SealItem> = {}): SealItem => ({ page, png, x: 100, y: 200, w: 113.4, h: 113.4, rotation: 0, ...extra });

async function docx() {
  const z = new JSZip();
  z.file('[Content_Types].xml', CT);
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="${NS.w}"><w:body>
    <w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:t>Page one</w:t></w:r></w:p>
    <w:p><w:r><w:t>end of one</w:t></w:r><w:r><w:br w:type="page"/></w:r><w:r><w:t>Page two</w:t></w:r></w:p>
    <w:p><w:r><w:lastRenderedPageBreak/><w:t>Page three</w:t></w:r></w:p>
    <w:sectPr/></w:body></w:document>`);
  return z.generateAsync({ type: 'uint8array' });
}

describe('Word', () => {
  it('finds a place at each paragraph start and after each page break', async () => {
    const doc = parseXml(await (await JSZip.loadAsync(await docx())).file('word/document.xml')!.async('string'));
    expect(docxPoints(doc).length).toBe(5);
  });

  it('marks every place for the preview', async () => {
    const { bytes, points } = await docxWithMarks(await docx());
    const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string');
    expect(points).toBe(5);
    expect(xml.match(/mcharvsealpt_/g)?.length).toBe(5);
  });

  it('adds a page-positioned picture at the start of the chosen page', async () => {
    // Shown page 2 starts at place 2 (after the page-break run)
    const out = await JSZip.loadAsync(await addDocxSeals(await docx(), [item(1, { rotation: 30 })], [0, 2, 4]));
    const xml = await out.file('word/document.xml')!.async('string');
    const doc = parseXml(xml);
    const anchor = doc.getElementsByTagNameNS(NS.wp, 'anchor')[0];
    expect(anchor).toBeTruthy();
    expect(anchor.getAttribute('behindDoc')).toBe('1');
    expect(doc.getElementsByTagNameNS(NS.wp, 'posOffset')[0].textContent).toBe(String(100 * 12700));
    expect(doc.getElementsByTagNameNS(NS.wp, 'posOffset')[1].textContent).toBe(String(200 * 12700));
    expect(doc.getElementsByTagNameNS(NS.a, 'xfrm')[0].getAttribute('rot')).toBe(String(30 * 60000));
    // The drawing run comes right after the run with the page break
    const p2 = doc.getElementsByTagNameNS(NS.w, 'p')[1];
    const runs = Array.from(p2.children).filter((c) => c.localName === 'r');
    expect(runs[1].getElementsByTagNameNS(NS.w, 'br').length).toBe(1);
    expect(runs[2].getElementsByTagNameNS(NS.w, 'drawing').length).toBe(1);
    // Picture, relationship and content type are all in place
    const relId = doc.getElementsByTagNameNS(NS.a, 'blip')[0].getAttributeNS(NS.r, 'embed');
    const rels = await out.file('word/_rels/document.xml.rels')!.async('string');
    expect(rels).toContain(`Id="${relId}"`);
    expect(rels).toContain('Target="media/mcharv-seal-1.png"');
    expect(out.file('word/media/mcharv-seal-1.png')).toBeTruthy();
    expect(await out.file('[Content_Types].xml')!.async('string')).toMatch(/Extension="png"/);
  });
});

async function xlsx(withDrawing = false) {
  const z = new JSZip();
  z.file('[Content_Types].xml', CT);
  z.file('xl/workbook.xml', `<workbook xmlns="${NS.x}" xmlns:r="${NS.r}"><sheets><sheet name="Invoice" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
  z.file('xl/sharedStrings.xml', `<sst xmlns="${NS.x}"><si><t>Total</t></si></sst>`);
  z.file('xl/worksheets/sheet1.xml', `<worksheet xmlns="${NS.x}" xmlns:r="${NS.r}"><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="20" customWidth="1"/></cols>`
    + `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>1250.5</v></c></row><row r="3" ht="30" customHeight="1"/></sheetData>`
    + `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${withDrawing ? '<drawing r:id="rId9"/>' : ''}<tableParts count="0"/></worksheet>`);
  if (withDrawing) {
    z.file('xl/worksheets/_rels/sheet1.xml.rels', `<Relationships xmlns="${NS.rel}"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
    z.file('xl/drawings/drawing1.xml', `<xdr:wsDr xmlns:xdr="${NS.xdr}" xmlns:a="${NS.a}"><xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="1" cy="1"/><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="7" name="x"/></xdr:nvSpPr></xdr:sp><xdr:clientData/></xdr:absoluteAnchor></xdr:wsDr>`);
  }
  return z.generateAsync({ type: 'uint8array' });
}

describe('Excel', () => {
  it('reads cells, column widths and row heights', async () => {
    const [s] = await readXlsx(await xlsx());
    expect(s.name).toBe('Invoice');
    expect(s.cells.get('0,0')).toBe('Total');
    expect(s.cells.get('0,1')).toBe('1250.5');
    expect(s.cols[0]).toBeCloseTo(excelColPt(20));
    expect(s.cols[1]).toBeCloseTo(48); // default 8.43 characters = 64 px
    expect(s.rows[2]).toBe(30);
  });

  it('adds a drawing with the seal anchored to the right cell', async () => {
    const bytes = await xlsx();
    const sheets = await readXlsx(bytes);
    // x just inside column B, y inside row 3
    const out = await JSZip.loadAsync(await addXlsxSeals(bytes, [item(0, { x: sheets[0].cols[0] + 5, y: 15 + 15 + 4 })], sheets));
    const ws = await out.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(ws.indexOf('<drawing')).toBeGreaterThan(ws.indexOf('<pageMargins'));
    expect(ws.indexOf('<drawing')).toBeLessThan(ws.indexOf('<tableParts'));
    const d = parseXml(await out.file('xl/drawings/drawing1.xml')!.async('string'));
    const from = d.getElementsByTagNameNS(NS.xdr, 'from')[0];
    expect(from.getElementsByTagNameNS(NS.xdr, 'col')[0].textContent).toBe('1');
    expect(from.getElementsByTagNameNS(NS.xdr, 'colOff')[0].textContent).toBe(String(5 * 12700));
    expect(from.getElementsByTagNameNS(NS.xdr, 'row')[0].textContent).toBe('2');
    expect(await out.file('xl/drawings/_rels/drawing1.xml.rels')!.async('string')).toContain('../media/mcharv-seal-1.png');
    expect(await out.file('[Content_Types].xml')!.async('string')).toContain('/xl/drawings/drawing1.xml');
  });

  it('adds to the sheet\'s existing drawing instead of a second one', async () => {
    const bytes = await xlsx(true);
    const out = await JSZip.loadAsync(await addXlsxSeals(bytes, [item(0)], await readXlsx(bytes)));
    const ws = await out.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(ws.match(/<drawing/g)?.length).toBe(1);
    const d = parseXml(await out.file('xl/drawings/drawing1.xml')!.async('string'));
    expect(d.documentElement.children.length).toBe(2);
    expect(d.getElementsByTagNameNS(NS.xdr, 'cNvPr')[1].getAttribute('id')).toBe('8');
  });
});

describe('PowerPoint', () => {
  it('adds the seal picture to the slide at the exact position', async () => {
    const z = new JSZip();
    z.file('[Content_Types].xml', CT);
    z.file('ppt/slides/slide1.xml', `<p:sld xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sld>`);
    const out = await JSZip.loadAsync(await addPptxSeals(await z.generateAsync({ type: 'uint8array' }), [item(0, { rotation: -15 })], [{ path: 'ppt/slides/slide1.xml', shapes: [] }]));
    const s = parseXml(await out.file('ppt/slides/slide1.xml')!.async('string'));
    const pic = s.getElementsByTagNameNS(NS.p, 'pic')[0];
    expect(pic.getElementsByTagNameNS(NS.p, 'cNvPr')[0].getAttribute('id')).toBe('2');
    const off = pic.getElementsByTagNameNS(NS.a, 'off')[0];
    expect(off.getAttribute('x')).toBe(String(100 * 12700));
    expect(pic.getElementsByTagNameNS(NS.a, 'xfrm')[0].getAttribute('rot')).toBe(String(345 * 60000));
    expect(await out.file('ppt/slides/_rels/slide1.xml.rels')!.async('string')).toContain('../media/mcharv-seal-1.png');
  });
});

describe('paths', () => {
  it('resolves relationship targets', () => {
    expect(resolvePath('xl/workbook.xml', 'worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml');
    expect(resolvePath('xl/worksheets/sheet1.xml', '../drawings/drawing1.xml')).toBe('xl/drawings/drawing1.xml');
    expect(resolvePath('xl/workbook.xml', '/xl/styles.xml')).toBe('xl/styles.xml');
  });
});

describe('Word company header', () => {
  const header = (firstOnly: boolean) => ({ png, x: 34, y: 22.7, w: 527, h: 79, firstOnly });

  it('goes into a new page header on every page, with the text pushed below it', async () => {
    const out = await JSZip.loadAsync(await addDocxSeals(await docx(), [], [0], header(false)));
    const doc = parseXml(await out.file('word/document.xml')!.async('string'));
    const sp = doc.getElementsByTagNameNS(NS.w, 'sectPr')[0];
    const ref = sp.firstElementChild!;
    expect(ref.localName).toBe('headerReference');
    expect(ref.getAttributeNS(NS.w, 'type')).toBe('default');
    const rels = await out.file('word/_rels/document.xml.rels')!.async('string');
    expect(rels).toContain(`Id="${ref.getAttributeNS(NS.r, 'id')}"`);
    expect(rels).toContain('Target="header-seal1.xml"');
    const hdr = parseXml(await out.file('word/header-seal1.xml')!.async('string'));
    expect(hdr.getElementsByTagNameNS(NS.wp, 'inline').length).toBe(1);
    expect(hdr.getElementsByTagNameNS(NS.w, 'ind')[0].getAttributeNS(NS.w, 'left')).toBe(String((34 - 72) * 20));
    expect(await out.file('word/_rels/header-seal1.xml.rels')!.async('string')).toContain('media/mcharv-seal-1.png');
    expect(await out.file('[Content_Types].xml')!.async('string')).toContain('/word/header-seal1.xml');
    expect(doc.getElementsByTagNameNS(NS.w, 'titlePg').length).toBe(0);
  });

  it('first page only uses Word\'s first-page header', async () => {
    const out = await JSZip.loadAsync(await addDocxSeals(await docx(), [], [0], header(true)));
    const doc = parseXml(await out.file('word/document.xml')!.async('string'));
    expect(doc.getElementsByTagNameNS(NS.w, 'headerReference')[0].getAttributeNS(NS.w, 'type')).toBe('first');
    expect(doc.getElementsByTagNameNS(NS.w, 'titlePg').length).toBe(1);
  });
});
