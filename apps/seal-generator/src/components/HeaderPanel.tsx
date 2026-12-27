import { useMemo, useRef, useState } from 'react';
import { buildLetterheadSvg, DEFAULT_LETTERHEAD, LETTERHEAD_FONTS, letterheadAspect, type LetterheadDesign, type LetterheadLayout } from '../lib/letterhead';
import { svgToDataUrl } from '../lib/seal';

interface Props {
  letterhead: LetterheadDesign;
  setLetterhead: (patch: Partial<LetterheadDesign>, key?: string) => void;
  onInsert: (allPages: boolean) => void;
  onDownloadPng: () => void;
  hasDoc: boolean;
  pageCount: number;
}

const LAYOUTS: { id: LetterheadLayout; name: string }[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'centred', name: 'Centred' },
  { id: 'banner', name: 'Banner' },
];

/** Company header (letterhead): edit, preview, insert at the top of the page(s). */
export function HeaderPanel({ letterhead: d, setLetterhead: set, onInsert, onDownloadPng, hasDoc, pageCount }: Props) {
  const [open, setOpen] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => svgToDataUrl(buildLetterheadSvg(d)), [d]);

  const onLogo = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.type)) { alert('Choose a PNG, JPG, SVG or WebP logo'); return; }
    if (f.size > 2 * 1024 * 1024) { alert('The logo must be under 2 MB'); return; }
    const r = new FileReader();
    r.onload = () => set({ logo: String(r.result) });
    r.readAsDataURL(f);
  };
  const field = (label: string, key: keyof LetterheadDesign, max = 120) => (
    <label className="field">{label}
      <input className="input" value={String(d[key] ?? '')} maxLength={max} onChange={(e) => set({ [key]: e.target.value } as Partial<LetterheadDesign>)} />
    </label>
  );

  return (
    <section>
      <button className="section-title w-full flex justify-between" onClick={() => setOpen((o) => !o)}>
        <span>6 · Company header</span><span>{open ? '▾' : '▸'}</span>
      </button>
      <div className="rounded-lg bg-white p-2 mb-2 cursor-pointer" onClick={() => setOpen(true)} title="Company header preview">
        <img src={preview} alt="Company header" className="w-full" style={{ aspectRatio: `${1 / letterheadAspect(d)}` }} />
      </div>
      <div className="flex gap-2 mb-2">
        <button className="btn btn-sm btn-primary flex-1" disabled={!hasDoc} onClick={() => onInsert(false)} title={hasDoc ? 'Top of this page' : 'Open a document first'}>＋ Insert header</button>
        {pageCount > 1 && <button className="btn btn-sm flex-1" onClick={() => onInsert(true)}>All {pageCount} pages</button>}
      </div>
      {open && (
        <div className="space-y-3">
          <div className="flex gap-2">
            {LAYOUTS.map((l) => (
              <button key={l.id} className={`btn btn-sm flex-1 ${d.layout === l.id ? 'btn-primary' : ''}`} onClick={() => set({ layout: l.id })}>{l.name}</button>
            ))}
          </div>
          {field('Company name', 'companyName', 90)}
          {field('Tagline', 'tagline', 90)}
          <label className="field">Address
            <textarea className="input" rows={2} value={d.address} maxLength={200} onChange={(e) => set({ address: e.target.value.replace(/\n/g, ' ') })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {field('Phone', 'phone', 40)}
            {field('Email', 'email', 60)}
          </div>
          {field('Website', 'website', 60)}
          <div className="grid grid-cols-2 gap-2">
            {field('CIN', 'cin', 30)}
            {field('GSTIN', 'gstin', 30)}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="field">Font
              <select className="input" value={d.font} onChange={(e) => set({ font: e.target.value as LetterheadDesign['font'] })}>
                {Object.entries(LETTERHEAD_FONTS).map(([k, f]) => <option key={k} value={k}>{f.name}</option>)}
              </select>
            </label>
            <div className="field">Colours
              <div className="flex gap-2">
                <input type="color" value={d.colour} onChange={(e) => set({ colour: e.target.value }, 'colour')} title="Main colour" className="h-8 w-full rounded cursor-pointer bg-transparent" />
                <input type="color" value={d.accent} onChange={(e) => set({ accent: e.target.value }, 'accent')} title="Accent colour" className="h-8 w-full rounded cursor-pointer bg-transparent" />
              </div>
            </div>
          </div>
          <label className="check"><input type="checkbox" checked={d.showRule} onChange={(e) => set({ showRule: e.target.checked })} /> Line under the header</label>
          <div className="flex gap-2 flex-wrap items-center">
            <button className="btn btn-sm" onClick={() => logoRef.current?.click()}>Change logo</button>
            {d.logo !== 'company' && <button className="btn btn-sm" onClick={() => set({ logo: 'company' })}>Company logo</button>}
            {d.logo && <button className="btn btn-sm btn-danger" onClick={() => set({ logo: null })}>No logo</button>}
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden"
              onChange={(e) => { onLogo(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="flex gap-2">
            <button className="btn btn-sm flex-1" onClick={onDownloadPng} title="For pasting into a Word header (Insert → Header → Edit)">⬇ Header PNG</button>
            <button className="btn btn-sm flex-1" onClick={() => { if (confirm('Put back the company details?')) set({ ...DEFAULT_LETTERHEAD }); }}>↺ Company details</button>
          </div>
        </div>
      )}
    </section>
  );
}
