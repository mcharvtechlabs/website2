import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyTemplate, buildSealSvg, sealAspect, svgToDataUrl, type SealDesign } from './lib/seal';
import { clampToPage, type Placement } from './lib/coords';
import { checkpoint, commit, createHistory, redo, replace, undo, type History } from './lib/history';
import { closeDocument, exportImage, exportOffice, exportPdf, exportSealPng, KIND_LABEL, loadDocument, sealedName, type LoadedDoc } from './lib/documents';
import { downloadBlob } from './lib/raster';
import { clamp, mmToPt, SEAL_MM } from './lib/units';
import { DEFAULT_SETTINGS, clearSettings, loadSettings, saveSettings, type SavedSettings } from './lib/storage';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { DocumentView } from './components/DocumentView';
import { PreviewModal } from './components/PreviewModal';

export interface EditState {
  design: SealDesign;
  placements: Placement[];
}

let idCounter = 0;
const newId = () => `${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export default function App() {
  const initial = useMemo(() => loadSettings(), []);
  const [hist, setHist] = useState<History<EditState>>(() => createHistory({ design: initial.design, placements: [] }));
  const [defaults, setDefaults] = useState<Omit<SavedSettings, 'design'>>({ colour: initial.colour, opacity: initial.opacity, rotation: initial.rotation, sizeMm: initial.sizeMm });
  const [doc, setDoc] = useState<LoadedDoc | null>(null);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lockAspect, setLockAspect] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [preview, setPreview] = useState<{ kind: 'pdf'; bytes: Uint8Array } | { kind: 'image'; url: string } | null>(null);
  const lastEdit = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  const { design, placements } = hist.present;
  const aspect = sealAspect(design);
  const selected = placements.find((p) => p.id === selectedId) || null;

  const toast = useCallback((text: string, error = false) => {
    setMessage({ text, error });
    window.clearTimeout((toast as unknown as { t?: number }).t);
    (toast as unknown as { t?: number }).t = window.setTimeout(() => setMessage(null), error ? 6000 : 3000);
  }, []);

  // Typing in a field: one undo step per field per second, not per key press
  const update = useCallback((next: EditState, key = '') => {
    const now = Date.now();
    const same = key && lastEdit.current.key === key && now - lastEdit.current.at < 1000;
    lastEdit.current = { key, at: now };
    setHist((h) => (same ? replace(h, next) : commit(h, next)));
  }, []);

  // ---------- design ----------
  const setDesign = (patch: Partial<SealDesign>, key = Object.keys(patch).join(',')) => {
    const nextDesign = { ...design, ...patch };
    const nextAspect = sealAspect(nextDesign);
    // A different shape changes the seal's height on the page
    const nextPlacements = nextAspect === aspect ? placements : placements.map((p) => fitPage({ ...p, h: p.w * nextAspect }));
    update({ design: nextDesign, placements: nextPlacements }, `design:${key}`);
  };
  const chooseTemplate = (id: string) => {
    const nextDesign = applyTemplate(design, id);
    const nextAspect = sealAspect(nextDesign);
    const w = mmToPt(nextDesign.shape === 'round' ? 40 : nextDesign.shape === 'oval' ? 50 : 60);
    setDefaults((d) => ({ ...d, sizeMm: Math.round((w * 25.4) / 72) }));
    update({ design: nextDesign, placements: placements.map((p) => fitPage({ ...p, w, h: w * nextAspect })) });
  };

  // ---------- placements ----------
  const pageSize = (pg: number) => doc?.pages[pg] ?? { width: mmToPt(210), height: mmToPt(297) };
  const fitPage = (p: Placement) => clampToPage(p, pageSize(p.page));
  const limits = { minW: mmToPt(SEAL_MM.min), maxW: mmToPt(SEAL_MM.max), minH: mmToPt(SEAL_MM.min * aspect * 0.5), maxH: mmToPt(SEAL_MM.max) };

  const setPlacements = (next: Placement[], key = '') => update({ design, placements: next }, key);
  const patchSelected = (patch: Partial<Placement>, key = '') => {
    if (!selected) return;
    setPlacements(placements.map((p) => (p.id === selected.id ? fitPage({ ...p, ...patch }) : p)), key ? `${selected.id}:${key}` : '');
  };

  const addSeal = (pg = page, at?: { x: number; y: number }) => {
    if (!doc) { toast('Upload a PDF or image first'); return; }
    const w = mmToPt(defaults.sizeMm);
    const h = w * aspect;
    const size = pageSize(pg);
    // Default spot: bottom-right, where seals usually go
    const x = at ? at.x - w / 2 : size.width - w - mmToPt(20);
    const y = at ? at.y - h / 2 : size.height - h - mmToPt(25);
    const p = fitPage({ id: newId(), page: pg, x, y, w, h, rotation: defaults.rotation, opacity: defaults.opacity, colour: defaults.colour });
    setPlacements([...placements, p]);
    setSelectedId(p.id);
  };

  const removeSelected = () => {
    if (!selected) return;
    setPlacements(placements.filter((p) => p.id !== selected.id));
    setSelectedId(null);
  };
  const duplicateSelected = () => {
    if (!selected) return;
    const p = fitPage({ ...selected, id: newId(), x: selected.x + mmToPt(8), y: selected.y + mmToPt(8) });
    setPlacements([...placements, p]);
    setSelectedId(p.id);
  };
  const applyToAllPages = () => {
    if (!selected || !doc) return;
    const others = placements.filter((p) => !(p.page !== selected.page && sameSpot(p, selected)));
    const copies = doc.pages.map((_, i) => i).filter((i) => i !== selected.page)
      .map((i) => fitPage({ ...selected, id: newId(), page: i }));
    setPlacements([...others, ...copies]);
    toast(`Seal added to all ${doc.pages.length} pages at the same position`);
  };
  const resetPosition = () => {
    if (!selected) return;
    const size = pageSize(selected.page);
    patchSelected({ x: size.width - selected.w - mmToPt(20), y: size.height - selected.h - mmToPt(25), rotation: 0 });
  };
  const resetSize = () => {
    if (!selected) return;
    const w = mmToPt(SEAL_MM.default);
    patchSelected({ w, h: w * aspect, x: selected.x + (selected.w - w) / 2, y: selected.y + (selected.h - w * aspect) / 2 });
  };

  // Left-panel controls change the selected seal (if any) and the defaults for new ones
  const setColour = (colour: string) => { setDefaults((d) => ({ ...d, colour })); patchSelected({ colour }); };
  const setOpacity = (opacity: number) => { setDefaults((d) => ({ ...d, opacity })); patchSelected({ opacity }, 'opacity'); };
  const setRotation = (rotation: number) => { setDefaults((d) => ({ ...d, rotation })); patchSelected({ rotation }, 'rotation'); };
  const setSizeMm = (mm: number) => {
    const v = clamp(mm, SEAL_MM.min, SEAL_MM.max);
    setDefaults((d) => ({ ...d, sizeMm: v }));
    if (selected) {
      const w = mmToPt(v), h = lockAspect ? w * (selected.h / selected.w) : selected.h;
      patchSelected({ w, h, x: selected.x + (selected.w - w) / 2, y: selected.y + (selected.h - h) / 2 }, 'size');
    }
  };

  // ---------- drag gestures ----------
  const onGestureStart = () => setHist((h) => checkpoint(h));
  const onLiveChange = (p: Placement) => setHist((h) => replace(h, { ...h.present, placements: h.present.placements.map((x) => (x.id === p.id ? fitPage(p) : x)) }));
  const onGestureEnd = () => { lastEdit.current = { key: '', at: 0 }; };

  // ---------- documents ----------
  const openFile = async (file: File) => {
    setBusy('Opening document…');
    try {
      const d = await loadDocument(file);
      closeDocument(doc);
      setDoc(d);
      setPage(0);
      setZoom(1);
      setSelectedId(null);
      // A new document starts without seals; the seal design is kept
      setHist(createHistory({ design, placements: [] }));
      const unit = d.kind === 'xlsx' ? 'sheet' : d.kind === 'pptx' ? 'slide' : 'page';
      toast(`${d.name} opened${d.kind !== 'image' ? ` · ${d.pages.length} ${unit}${d.pages.length > 1 ? 's' : ''}` : ''}. Click "Insert seal" to stamp it.`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally { setBusy(''); }
  };

  const build = async () => {
    if (!doc) throw new Error('Upload a document first');
    if (!placements.length) throw new Error('Insert at least one seal first');
    if (doc.kind === 'pdf') return { kind: 'pdf' as const, bytes: await exportPdf(doc, design, placements) };
    if (doc.kind === 'image') return { kind: 'image' as const, blob: await exportImage(doc, design, placements) };
    return { kind: 'office' as const, blob: await exportOffice(doc, design, placements) };
  };
  const downloadDoc = async () => {
    setBusy('Creating the stamped file…');
    try {
      const r = await build();
      const name = sealedName(doc!);
      if (r.kind === 'pdf') downloadBlob(new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), name);
      else downloadBlob(r.blob, name);
      toast(r.kind === 'office' ? `Downloaded ${name}: the seal is a picture in the file, so you can still move it there` : 'Downloaded');
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };
  const openPreview = async () => {
    setBusy('Preparing the preview…');
    try {
      const r = await build();
      if (r.kind === 'office') return;
      setPreview(r.kind === 'pdf' ? { kind: 'pdf', bytes: r.bytes } : { kind: 'image', url: URL.createObjectURL(r.blob) });
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };
  const closePreview = () => { if (preview?.kind === 'image') URL.revokeObjectURL(preview.url); setPreview(null); };

  const sealColour = selected?.colour ?? defaults.colour;
  const sealOpacity = selected?.opacity ?? defaults.opacity;
  const sealRotation = selected?.rotation ?? defaults.rotation;
  const sealWidthMm = selected ? (selected.w * 25.4) / 72 : defaults.sizeMm;
  const fileStem = design.companyName.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'seal';
  const downloadSealPng = async () => {
    setBusy('Creating the seal image…');
    try {
      downloadBlob(await exportSealPng(design, sealColour, sealOpacity, sealRotation, sealWidthMm), `${fileStem}-${design.template}.png`);
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };
  const downloadSealSvg = () => {
    const svg = buildSealSvg(design, { colour: sealColour, opacity: sealOpacity, rotation: sealRotation, idPrefix: 'seal' });
    // Physical size, so it prints and inserts at the chosen size
    const sized = svg.replace(/width="1000" height="(\d+)"/, (_m, h) => `width="${sealWidthMm.toFixed(1)}mm" height="${((sealWidthMm * Number(h)) / 1000).toFixed(1)}mm"`);
    downloadBlob(new Blob([sized], { type: 'image/svg+xml' }), `${fileStem}-${design.template}.svg`);
  };

  // ---------- persistence ----------
  const saveDesign = () => {
    const err = saveSettings({ design, ...defaults });
    toast(err || 'Seal design saved in this browser: it will be used for your next documents too', !!err);
  };
  const resetDesign = () => {
    if (!confirm('Reset the seal to the default design? Your saved design in this browser is removed too.')) return;
    clearSettings();
    setDefaults({ colour: DEFAULT_SETTINGS.colour, opacity: DEFAULT_SETTINGS.opacity, rotation: DEFAULT_SETTINGS.rotation, sizeMm: DEFAULT_SETTINGS.sizeMm });
    const w = mmToPt(DEFAULT_SETTINGS.sizeMm);
    const a = sealAspect(DEFAULT_SETTINGS.design);
    update({ design: DEFAULT_SETTINGS.design, placements: placements.map((p) => fitPage({ ...p, w, h: w * a })) });
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); setHist((h) => (e.shiftKey ? redo(h) : undo(h))); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); setHist(redo); return; }
      if (!selected) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
      const step = e.shiftKey ? mmToPt(5) : mmToPt(0.5);
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const m = moves[e.key];
      if (m) { e.preventDefault(); patchSelected({ x: selected.x + m[0], y: selected.y + m[1] }, 'nudge'); }
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Seal images for the editor (one per colour; opacity and rotation are applied with CSS)
  const srcCache = useMemo(() => new Map<string, string>(), [design]);
  const sealSrc = (p: Placement) => {
    let s = srcCache.get(p.colour);
    if (!s) { s = svgToDataUrl(buildSealSvg(design, { colour: p.colour, idPrefix: `p${p.colour.slice(1)}` })); srcCache.set(p.colour, s); }
    return s;
  };
  const standaloneSrc = useMemo(() => svgToDataUrl(buildSealSvg(design, { colour: sealColour, opacity: sealOpacity, rotation: sealRotation, idPrefix: 'standalone' })), [design, sealColour, sealOpacity, sealRotation]);

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center justify-between gap-4 px-5 py-3 border-b border-gold/20 bg-navy2">
        <div>
          <h1 className="font-display font-black uppercase tracking-[1.5px] text-cream text-2xl leading-none">🔏 Seal Generator</h1>
          <p className="text-muted text-xs mt-1">Company seals and stamps for {design.companyName || 'your company'} · documents stay on this device</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => addSeal()} disabled={!doc}>＋ Insert seal</button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 p-3">
        <LeftPanel
          design={design} setDesign={setDesign} chooseTemplate={chooseTemplate}
          colour={sealColour} setColour={setColour} opacity={sealOpacity} setOpacity={setOpacity}
          rotation={sealRotation} setRotation={setRotation} sizeMm={sealWidthMm} setSizeMm={setSizeMm}
          onFile={openFile} docName={doc?.name} onSave={saveDesign} onReset={resetDesign} hasSelection={!!selected}
        />

        <main className="panel flex-1 min-w-0 min-h-[420px] overflow-hidden">
          {doc ? (
            <DocumentView doc={doc} page={page} setPage={setPage} zoom={zoom} setZoom={setZoom} placements={placements}
              selectedId={selectedId} setSelectedId={setSelectedId} sealSrc={sealSrc} lockAspect={lockAspect} limits={limits}
              onGestureStart={onGestureStart} onLiveChange={onLiveChange} onGestureEnd={onGestureEnd}
              onAddAt={(pg, x, y) => addSeal(pg, { x, y })} />
          ) : (
            <div className="h-full flex flex-col items-center justify-center gap-5 p-8 text-center">
              <div className="checker rounded-xl p-6 shadow-2xl"><img src={standaloneSrc} alt="Seal preview" style={{ width: 300, height: 300 * aspect }} /></div>
              <p className="text-muted max-w-md text-sm">This is your seal. Download it as a PNG or SVG, or upload a PDF, PNG or JPG on the left to stamp a document.
                The PNG is tagged with its real size, so in Word or Excel it inserts at exactly {Math.round(sealWidthMm)} mm.</p>
              <div className="flex gap-2 flex-wrap justify-center">
                <button className="btn btn-primary" onClick={downloadSealPng}>⬇ Seal PNG</button>
                <button className="btn" onClick={downloadSealSvg}>⬇ Seal SVG</button>
              </div>
            </div>
          )}
        </main>

        <RightPanel
          selected={selected} doc={doc} aspectLocked={lockAspect} setAspectLocked={setLockAspect}
          patch={patchSelected} onApplyAll={applyToAllPages} onResetPosition={resetPosition} onResetSize={resetSize}
          onDuplicate={duplicateSelected} onDelete={removeSelected} setColour={setColour} count={placements.length}
          pageCount={doc?.pages.length ?? 0} page={page}
        />
      </div>

      <footer className="flex items-center gap-2 flex-wrap px-4 py-2.5 border-t border-gold/20 bg-navy2">
        <button className="btn btn-sm" onClick={() => setHist(undo)} disabled={!hist.past.length} title="Ctrl+Z">↶ Undo</button>
        <button className="btn btn-sm" onClick={() => setHist(redo)} disabled={!hist.future.length} title="Ctrl+Y">↷ Redo</button>
        <button className="btn btn-sm btn-danger" onClick={removeSelected} disabled={!selected} title="Delete key">🗑 Delete seal</button>
        <span className="text-xs text-muted ml-2">{busy || message?.text ? '' : `${placements.length} seal${placements.length === 1 ? '' : 's'} placed`}</span>
        {(busy || message) && <span className={`text-sm ml-2 ${message?.error && !busy ? 'text-red-300' : 'text-gold2'}`}>{busy || message?.text}</span>}
        <div className="flex-1" />
        {(!doc || doc.kind === 'pdf' || doc.kind === 'image') && <button className="btn btn-sm" onClick={openPreview} disabled={!doc || !placements.length || !!busy}>👁 Preview</button>}
        <button className="btn btn-sm btn-primary" onClick={downloadDoc} disabled={!doc || !placements.length || !!busy}>⬇ Download {doc ? KIND_LABEL[doc.kind] : 'PDF'}</button>
        <button className="btn btn-sm" onClick={downloadSealPng} disabled={!!busy}>⬇ Seal PNG</button>
        <button className="btn btn-sm" onClick={downloadSealSvg}>⬇ Seal SVG</button>
      </footer>

      {preview && <PreviewModal preview={preview} onClose={closePreview} onDownload={() => { closePreview(); downloadDoc(); }} />}
    </div>
  );
}

const sameSpot = (a: Placement, b: Placement) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
