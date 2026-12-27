import { useRef, useState, type ReactNode } from 'react';
import { FONT_OPTIONS, SEAL_COLOURS, SEAL_TEMPLATES, buildSealSvg, svgToDataUrl, type SealDesign } from '../lib/seal';
import { ACCEPTED } from '../lib/documents';
import { SEAL_MM, round } from '../lib/units';

interface Props {
  design: SealDesign;
  setDesign: (patch: Partial<SealDesign>, key?: string) => void;
  chooseTemplate: (id: string) => void;
  colour: string;
  setColour: (c: string) => void;
  opacity: number;
  setOpacity: (o: number) => void;
  rotation: number;
  setRotation: (r: number) => void;
  sizeMm: number;
  setSizeMm: (mm: number) => void;
  onFile: (f: File) => void;
  docName?: string;
  onSave: () => void;
  onReset: () => void;
  hasSelection: boolean;
  /** Extra sections (the company header) */
  children?: ReactNode;
}

// Small template previews, built once
const THUMBS = new Map<string, string>();
function thumb(design: SealDesign, id: string) {
  const key = `${id}|${design.companyName}`;
  let s = THUMBS.get(key);
  if (!s) {
    const t = SEAL_TEMPLATES.find((x) => x.id === id)!;
    s = svgToDataUrl(buildSealSvg({ ...design, ...t.design, template: id, style: 'clean', logo: null }, { colour: '#0C1E35', idPrefix: `t-${id}` }));
    if (THUMBS.size > 60) THUMBS.clear();
    THUMBS.set(key, s);
  }
  return s;
}

export function LeftPanel(p: Props) {
  const { design: d, setDesign } = p;
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [open, setOpen] = useState({ templates: true, text: true, look: false });
  const isRing = d.shape !== 'rect';

  const onLogo = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.type)) { alert('Choose a PNG, JPG, SVG or WebP logo'); return; }
    if (f.size > 2 * 1024 * 1024) { alert('The logo must be under 2 MB'); return; }
    const r = new FileReader();
    r.onload = () => setDesign({ logo: String(r.result) });
    r.readAsDataURL(f);
  };

  return (
    <aside className="panel lg:w-80 shrink-0 overflow-y-auto p-4 space-y-5">
      {/* Upload */}
      <section>
        <h2 className="section-title">1 · Document</h2>
        <div
          className={`rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition ${dragOver ? 'border-gold bg-gold/10' : 'border-gold/30 hover:border-gold/60'}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) p.onFile(f); }}
        >
          <div className="text-2xl">📄</div>
          <div className="text-sm text-cream mt-1">{p.docName ? <>Open another file</> : <>Drop a PDF, Word, Excel, PowerPoint or image here</>}</div>
          <div className="text-xs text-muted mt-1">{p.docName ? p.docName : 'or click to choose · never uploaded anywhere'}</div>
          <input ref={fileRef} type="file" accept={ACCEPTED} className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onFile(f); e.target.value = ''; }} />
        </div>
      </section>

      {/* Templates */}
      <section>
        <button className="section-title w-full flex justify-between" onClick={() => setOpen((o) => ({ ...o, templates: !o.templates }))}>
          <span>2 · Seal type</span><span>{open.templates ? '▾' : '▸'}</span>
        </button>
        {open.templates && (
          <div className="grid grid-cols-2 gap-2">
            {SEAL_TEMPLATES.map((t) => (
              <button key={t.id} onClick={() => p.chooseTemplate(t.id)} title={t.description}
                className={`rounded-lg p-2 text-left bg-cream/95 transition ${d.template === t.id ? 'ring-2 ring-gold' : 'opacity-80 hover:opacity-100'}`}>
                <img src={thumb(d, t.id)} alt="" className="w-full h-16 object-contain" />
                <span className="block text-[11px] leading-tight text-navy font-semibold mt-1">{t.name}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Text */}
      <section>
        <button className="section-title w-full flex justify-between" onClick={() => setOpen((o) => ({ ...o, text: !o.text }))}>
          <span>3 · Text</span><span>{open.text ? '▾' : '▸'}</span>
        </button>
        {open.text && (
          <div className="space-y-3">
            <label className="field">Company name
              <input className="input" value={d.companyName} maxLength={90} onChange={(e) => setDesign({ companyName: e.target.value })} />
            </label>
            {isRing ? (
              <>
                <label className="check"><input type="checkbox" checked={d.showCentreText} onChange={(e) => setDesign({ showCentreText: e.target.checked })} /> Centre text</label>
                {d.showCentreText && (
                  <label className="field">Centre text <span className="text-muted">(new line with |)</span>
                    <input className="input" value={d.centreText} maxLength={60} onChange={(e) => setDesign({ centreText: e.target.value })} />
                  </label>
                )}
                <label className="field">Bottom text <span className="text-muted">(optional, e.g. city)</span>
                  <input className="input" value={d.bottomText} maxLength={40} onChange={(e) => setDesign({ bottomText: e.target.value })} />
                </label>
                <label className="check"><input type="checkbox" checked={d.showStar} onChange={(e) => setDesign({ showStar: e.target.checked })} /> Stars between texts</label>
              </>
            ) : (
              <>
                <label className="check"><input type="checkbox" checked={d.prefixFor} onChange={(e) => setDesign({ prefixFor: e.target.checked })} /> Start with "For"</label>
                <label className="check"><input type="checkbox" checked={d.showSignatureSpace} onChange={(e) => setDesign({ showSignatureSpace: e.target.checked })} /> Space to sign</label>
                <label className="field">Signatory name <span className="text-muted">(optional)</span>
                  <input className="input" value={d.signatoryName} maxLength={50} onChange={(e) => setDesign({ signatoryName: e.target.value })} />
                </label>
                <label className="field">Role / title
                  <input className="input" value={d.signatoryRole} maxLength={50} list="roles" onChange={(e) => setDesign({ signatoryRole: e.target.value })} />
                  <datalist id="roles">
                    {['Authorised Signatory', 'Director', 'Managing Director', 'Proprietor', 'Partner', 'Company Secretary'].map((r) => <option key={r} value={r} />)}
                  </datalist>
                </label>
                <label className="field">Small line <span className="text-muted">(CIN, GSTIN or address)</span>
                  <input className="input" value={d.subText} maxLength={80} onChange={(e) => setDesign({ subText: e.target.value })} />
                </label>
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="field">Font
                <select className="input" value={d.fontFamily} onChange={(e) => setDesign({ fontFamily: e.target.value })}>
                  {FONT_OPTIONS.map((f) => <option key={f.name} value={f.value}>{f.name}</option>)}
                </select>
              </label>
              <label className="field">Weight
                <select className="input" value={d.fontWeight} onChange={(e) => setDesign({ fontWeight: e.target.value as SealDesign['fontWeight'] })}>
                  <option value="bold">Bold</option><option value="normal">Regular</option>
                </select>
              </label>
            </div>
            <Slider label="Text size" value={d.fontSize} min={30} max={120} onChange={(v) => setDesign({ fontSize: v })} />
            {isRing && <Slider label="Text spread around ring" value={d.textSpacing} min={40} max={100} unit="%" onChange={(v) => setDesign({ textSpacing: v })} />}
            {isRing && d.showCentreText && <Slider label="Centre text size" value={d.centreFontSize} min={30} max={110} onChange={(v) => setDesign({ centreFontSize: v })} />}
          </div>
        )}
      </section>

      {/* Ink and size */}
      <section className="space-y-3">
        <h2 className="section-title">4 · Ink & size {p.hasSelection && <span className="normal-case tracking-normal text-gold2 font-normal">(selected seal)</span>}</h2>
        <div className="flex gap-2">
          {SEAL_COLOURS.map((c) => (
            <button key={c.value} onClick={() => p.setColour(c.value)} title={c.name}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold text-white border ${p.colour.toUpperCase() === c.value ? 'ring-2 ring-gold border-transparent' : 'border-white/20'}`}
              style={{ background: c.value }}>{c.name}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {(['rubber', 'clean'] as const).map((s) => (
            <button key={s} className={`btn btn-sm flex-1 ${d.style === s ? 'btn-primary' : ''}`} onClick={() => setDesign({ style: s })}>
              {s === 'rubber' ? 'Real rubber stamp' : 'Clean digital'}
            </button>
          ))}
        </div>
        <Slider label="Size" value={round(p.sizeMm, 0)} min={SEAL_MM.min} max={SEAL_MM.max} unit=" mm" onChange={p.setSizeMm} />
        <Slider label="Opacity" value={Math.round(p.opacity * 100)} min={20} max={100} unit="%" onChange={(v) => p.setOpacity(v / 100)} />
        <Slider label="Rotation" value={Math.round(p.rotation)} min={-180} max={180} unit="°" onChange={p.setRotation} />
      </section>

      {/* Look */}
      <section>
        <button className="section-title w-full flex justify-between" onClick={() => setOpen((o) => ({ ...o, look: !o.look }))}>
          <span>5 · Border & logo</span><span>{open.look ? '▾' : '▸'}</span>
        </button>
        {open.look && (
          <div className="space-y-3">
            <Slider label="Border thickness" value={d.borderThickness} min={3} max={30} onChange={(v) => setDesign({ borderThickness: v })} />
            {isRing && <Slider label="Outer size" value={d.outerDiameter} min={70} max={100} unit="%" onChange={(v) => setDesign({ outerDiameter: v })} />}
            {isRing && <Slider label="Inner ring size" value={d.innerDiameter} min={30} max={75} unit="%" onChange={(v) => setDesign({ innerDiameter: v })} />}
            <div className="flex gap-2 items-center">
              <button className="btn btn-sm" onClick={() => logoRef.current?.click()}>{d.logo ? 'Change logo' : 'Add logo'}</button>
              {d.logo && <button className="btn btn-sm btn-danger" onClick={() => setDesign({ logo: null })}>Remove</button>}
              <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden"
                onChange={(e) => { onLogo(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            {d.logo && <label className="check"><input type="checkbox" checked={d.tintLogo} onChange={(e) => setDesign({ tintLogo: e.target.checked })} /> Print logo in the ink colour</label>}
            <p className="text-xs text-muted">Round and oval seals show the logo in the centre, above any centre text.</p>
          </div>
        )}
      </section>

      {p.children}

      <section className="flex gap-2 pt-1">
        <button className="btn btn-sm flex-1" onClick={p.onSave} title="Keeps the seal design in this browser (never your documents)">💾 Save design</button>
        <button className="btn btn-sm flex-1" onClick={p.onReset}>↺ Reset</button>
      </section>
    </aside>
  );
}

function Slider({ label, value, min, max, unit = '', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="flex justify-between"><span>{label}</span>
        <input type="number" className="input !w-16 !py-0 !px-1 text-right" value={value} min={min} max={max}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); }} />
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#D4A032]" />
      {unit && <span className="sr-only">{unit}</span>}
    </label>
  );
}
