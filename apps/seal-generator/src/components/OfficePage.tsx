import { useLayoutEffect, useRef } from 'react';
import type { LoadedDoc } from '../lib/documents';

type OfficeDoc = Extract<LoadedDoc, { kind: 'docx' | 'xlsx' | 'pptx' }>;

/**
 * One page of a Word, Excel or PowerPoint file, laid out in points and scaled to the editor's zoom
 * (`scale` = screen pixels per point; CSS points are 4/3 px, hence the 0.75).
 */
export function OfficePage({ doc, page, scale }: { doc: OfficeDoc; page: number; scale: number }) {
  const info = doc.pages[page];
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" data-pagebg="1">
      <div style={{ width: `${info.width}pt`, height: `${info.height}pt`, transform: `scale(${scale * 0.75})`, transformOrigin: '0 0' }}>
        {doc.kind === 'docx' && <WordPage section={doc.sections[page]} />}
        {doc.kind === 'xlsx' && <SheetPage doc={doc} page={page} />}
        {doc.kind === 'pptx' && <SlidePage doc={doc} page={page} />}
      </div>
    </div>
  );
}

function WordPage({ section }: { section: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    section.style.margin = '0';
    section.style.height = section.style.minHeight;
    host.appendChild(section);
    return () => { if (section.parentNode === host) host.removeChild(section); };
  }, [section]);
  return <div ref={ref} />;
}

function SheetPage({ doc, page }: { doc: Extract<OfficeDoc, { kind: 'xlsx' }>; page: number }) {
  const sheet = doc.sheets[page];
  const covered = new Set<string>();
  const spans = new Map<string, { rs: number; cs: number }>();
  for (const m of sheet.merges) {
    spans.set(`${m.r0},${m.c0}`, { rs: m.r1 - m.r0 + 1, cs: m.c1 - m.c0 + 1 });
    for (let r = m.r0; r <= m.r1; r++) for (let c = m.c0; c <= m.c1; c++) if (r !== m.r0 || c !== m.c0) covered.add(`${r},${c}`);
  }
  return (
    <table className="bg-white text-black" style={{ borderCollapse: 'collapse', tableLayout: 'fixed', fontFamily: 'Calibri, Carlito, Arial, sans-serif', fontSize: '11pt' }}>
      <colgroup>{sheet.cols.map((w, i) => <col key={i} style={{ width: `${w}pt` }} />)}</colgroup>
      <tbody>
        {sheet.rows.map((h, r) => (
          <tr key={r} style={{ height: `${h}pt` }}>
            {sheet.cols.map((_, c) => {
              const k = `${r},${c}`;
              if (covered.has(k)) return null;
              const v = sheet.cells.get(k);
              const span = spans.get(k);
              const numeric = v !== undefined && /^-?[\d.,]+%?$/.test(v);
              return (
                <td key={c} rowSpan={span?.rs} colSpan={span?.cs}
                  style={{ border: '0.5pt solid #d4d4d4', padding: '0 2pt', overflow: 'hidden', whiteSpace: 'nowrap', textAlign: numeric ? 'right' : 'left', verticalAlign: 'bottom', maxHeight: `${h}pt` }}>
                  {v}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SlidePage({ doc, page }: { doc: Extract<OfficeDoc, { kind: 'pptx' }>; page: number }) {
  const slide = doc.slides[page];
  const info = doc.pages[page];
  return (
    <div className="relative text-black" style={{ width: `${info.width}pt`, height: `${info.height}pt`, background: slide.background || '#fff', fontFamily: 'Calibri, Carlito, Arial, sans-serif' }}>
      {slide.shapes.map((s, i) => (
        <div key={i} style={{
          position: 'absolute', left: `${s.x}pt`, top: `${s.y}pt`, width: `${s.w}pt`, height: `${s.h}pt`,
          transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined, background: s.fill, overflow: 'hidden',
          display: 'flex', flexDirection: 'column', justifyContent: s.anchor === 'center' ? 'center' : s.anchor === 'end' ? 'flex-end' : 'flex-start', padding: s.text ? '3.6pt 7.2pt' : 0,
        }}>
          {s.image && <img src={s.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'fill' }} />}
          {s.text?.map((p, j) => (
            <div key={j} style={{ fontSize: `${p.size}pt`, fontWeight: p.bold ? 700 : 400, textAlign: p.align as 'left', lineHeight: 1.15, minHeight: `${p.size * 1.15}pt` }}>{p.text}</div>
          ))}
        </div>
      ))}
    </div>
  );
}
