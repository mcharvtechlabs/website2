import type { Placement } from '../lib/coords';
import type { LoadedDoc } from '../lib/documents';
import { SEAL_COLOURS } from '../lib/seal';
import { mmToPt, ptToMm, round, SEAL_MM } from '../lib/units';

interface Props {
  selected: Placement | null;
  doc: LoadedDoc | null;
  aspectLocked: boolean;
  setAspectLocked: (v: boolean) => void;
  patch: (p: Partial<Placement>, key?: string) => void;
  onApplyAll: () => void;
  onResetPosition: () => void;
  onResetSize: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  setColour: (c: string) => void;
  count: number;
  pageCount: number;
  page: number;
  /** Allowed width in mm for the selected item (seals 15-100, the header up to the page width) */
  sizeRange: { min: number; max: number };
}

export function RightPanel(p: Props) {
  const s = p.selected;
  if (!s) {
    return (
      <aside className="panel lg:w-64 shrink-0 p-4 space-y-3 text-sm">
        <h2 className="section-title">Selected seal</h2>
        <p className="text-muted">{p.doc
          ? p.count ? 'Click a seal on the page to move, resize or rotate it.' : 'Click “Insert seal” (or double-click the page) to place your seal.'
          : 'Upload a document to place seals on it.'}</p>
        <div className="text-xs text-muted space-y-1 pt-2 border-t border-gold/15">
          <p><b className="text-ink">Arrows</b> move 0.5 mm · <b className="text-ink">Shift</b> 5 mm</p>
          <p><b className="text-ink">Delete</b> removes · <b className="text-ink">Ctrl+D</b> duplicates</p>
          <p><b className="text-ink">Ctrl+Z / Ctrl+Y</b> undo / redo</p>
          <p><b className="text-ink">Shift</b> while rotating snaps to 15°</p>
        </div>
      </aside>
    );
  }

  const header = s.kind === 'header';
  const wMm = ptToMm(s.w), hMm = ptToMm(s.h);
  const setW = (mm: number) => {
    const w = mmToPt(Math.min(p.sizeRange.max, Math.max(p.sizeRange.min, mm)));
    const h = p.aspectLocked ? w * (s.h / s.w) : s.h;
    p.patch({ w, h, x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2 }, 'w');
  };
  const setH = (mm: number) => {
    const h = mmToPt(Math.min(header ? 400 : SEAL_MM.max, Math.max(5, mm)));
    const w = p.aspectLocked ? h * (s.w / s.h) : s.w;
    p.patch({ w, h, x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2 }, 'h');
  };

  return (
    <aside className="panel lg:w-64 shrink-0 p-4 space-y-4 overflow-y-auto text-sm">
      <h2 className="section-title">{header ? 'Company header' : 'Selected seal'} <span className="normal-case tracking-normal font-normal text-muted">· page {s.page + 1}</span></h2>

      <div className="grid grid-cols-2 gap-2">
        <Num label="X (mm)" value={ptToMm(s.x)} onChange={(v) => p.patch({ x: mmToPt(v) }, 'x')} />
        <Num label="Y (mm)" value={ptToMm(s.y)} onChange={(v) => p.patch({ y: mmToPt(v) }, 'y')} />
        <Num label="Width (mm)" value={wMm} onChange={setW} />
        <Num label="Height (mm)" value={hMm} onChange={setH} />
      </div>
      <p className="text-[11px] text-muted -mt-2">Measured from the top-left corner of the page.</p>

      <label className="check"><input type="checkbox" checked={p.aspectLocked} onChange={(e) => p.setAspectLocked(e.target.checked)} /> Lock aspect ratio</label>

      <label className="field">Size
        <input type="range" min={p.sizeRange.min} max={p.sizeRange.max} step={0.5} value={round(wMm, 1)} onChange={(e) => setW(Number(e.target.value))} className="w-full accent-[#D4A032]" />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <Num label="Rotation (°)" value={s.rotation} step={1} onChange={(v) => p.patch({ rotation: ((v + 540) % 360) - 180 }, 'rot')} />
        <Num label="Opacity (%)" value={s.opacity * 100} step={5} onChange={(v) => p.patch({ opacity: Math.min(1, Math.max(0.1, v / 100)) }, 'op')} />
      </div>

      {header ? <p className="text-xs text-muted">Edit the header's text, logo and colours under “6 · Company header” on the left.{p.doc?.kind === 'docx' && <><br /><br />In Word it goes into the page header (every page, or only the first page if you put it only on page 1), and the text moves down to make room.</>}</p> : <div className="flex gap-2">
        {SEAL_COLOURS.map((c) => (
          <button key={c.value} onClick={() => p.setColour(c.value)} title={c.name} aria-label={c.name}
            className={`h-7 flex-1 rounded-md border ${s.colour.toUpperCase() === c.value ? 'ring-2 ring-gold border-transparent' : 'border-white/20'}`}
            style={{ background: c.value }} />
        ))}
      </div>}

      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gold/15">
        <button className="btn btn-sm" onClick={p.onResetSize}>Reset size</button>
        <button className="btn btn-sm" onClick={p.onResetPosition}>Reset position</button>
        <button className="btn btn-sm" onClick={p.onDuplicate}>⧉ Duplicate</button>
        <button className="btn btn-sm btn-danger" onClick={p.onDelete}>🗑 Delete</button>
      </div>
      {p.pageCount > 1 && (
        <button className="btn btn-sm w-full" onClick={p.onApplyAll}>📑 Same seal on all {p.pageCount} pages</button>
      )}
    </aside>
  );
}

function Num({ label, value, onChange, step = 0.5 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="field">{label}
      <input type="number" className="input" step={step} value={round(value, 1)}
        onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}
