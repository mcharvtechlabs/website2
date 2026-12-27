import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { renderPdfPage, type LoadedDoc } from '../lib/documents';
import type { Placement } from '../lib/coords';
import { SealOverlay } from './SealOverlay';
import { OfficePage } from './OfficePage';

interface Props {
  doc: LoadedDoc;
  page: number;
  setPage: (n: number) => void;
  zoom: number;
  setZoom: (z: number) => void;
  placements: Placement[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  sealSrc: (p: Placement) => string;
  lockAspect: boolean;
  limits: (p: Placement) => { minW: number; maxW: number; minH: number; maxH: number };
  onGestureStart: () => void;
  onLiveChange: (p: Placement) => void;
  onGestureEnd: () => void;
  onAddAt: (page: number, x: number, y: number) => void;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export function DocumentView(props: Props) {
  const { doc, page, setPage, zoom, setZoom, placements, selectedId, setSelectedId } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fit, setFit] = useState(1);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');
  const info = doc.pages[page];

  // Fit the page width to the available space; zoom multiplies that
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setFit(Math.max(0.2, (el.clientWidth - 48) / info.width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [info.width]);
  const scale = fit * zoom; // CSS pixels per point

  // One render at a time on the canvas: a new one waits for the cancelled one to finish
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (doc.kind !== 'pdf' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let job: { cancel: () => void } | null = null;
    let cancelled = false;
    setRendering(true);
    setError('');
    const run = chain.current.catch(() => {}).then(() => {
      if (cancelled) return;
      const r = renderPdfPage(doc.pdf, page, canvas, scale);
      job = r;
      return r.promise;
    });
    chain.current = run;
    run.catch((e) => { if (!cancelled && e?.name !== 'RenderingCancelledException') setError(`This page could not be shown: ${e.message}`); })
      .finally(() => { if (!cancelled) setRendering(false); });
    return () => { cancelled = true; job?.cancel(); };
  }, [doc, page, scale]);

  const onPageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.pagebg) return;
    setSelectedId(null);
  };
  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.pagebg) return;
    const r = e.currentTarget.getBoundingClientRect();
    props.onAddAt(page, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
  };

  const here = placements.filter((p) => p.page === page);
  const zoomStep = (dir: number) => {
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
    setZoom(ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 2 : i) + dir))]);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2 flex-wrap px-3 py-2 border-b border-gold/20 bg-navy2/60">
        <button className="btn btn-sm" onClick={() => zoomStep(-1)} title="Zoom out">−</button>
        <span className="text-sm w-14 text-center text-cream">{Math.round(zoom * 100)}%</span>
        <button className="btn btn-sm" onClick={() => zoomStep(1)} title="Zoom in">+</button>
        <button className="btn btn-sm" onClick={() => setZoom(1)} title="Fit to width">Fit</button>
        <div className="flex-1" />
        {doc.kind === 'xlsx' && <span className="text-sm text-gold2 truncate max-w-48" title="Worksheet">📊 {doc.sheets[page].name}</span>}
        {doc.kind === 'docx' && <span className="text-xs text-muted hidden xl:inline" title="Word lays out pages itself; the text may sit slightly differently, the seal's place on the page is exact">Word preview: text may flow slightly differently in Word</span>}
        {doc.pages.length > 1 && (
          <div className="flex items-center gap-2">
            <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span className="text-sm text-cream">Page{' '}
              <input type="number" min={1} max={doc.pages.length} value={page + 1}
                onChange={(e) => { const n = Number(e.target.value) - 1; if (n >= 0 && n < doc.pages.length) setPage(n); }}
                className="input !w-14 !py-0.5 inline-block text-center" /> of {doc.pages.length}</span>
            <button className="btn btn-sm" disabled={page >= doc.pages.length - 1} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        )}
      </div>
      <div className="flex flex-1 min-h-0">
        {doc.kind === 'pdf' && doc.pages.length > 1 && <Thumbnails doc={doc} page={page} setPage={setPage} placements={placements} />}
        <div ref={wrapRef} className="flex-1 overflow-auto p-6 bg-navy/60">
          <div className="relative mx-auto shadow-2xl bg-white" style={{ width: info.width * scale, height: info.height * scale }}
            onMouseDown={onPageClick} onDoubleClick={onDoubleClick} data-pagebg="1">
            {doc.kind === 'pdf' && <canvas ref={canvasRef} className="block pointer-events-none" />}
            {doc.kind === 'image' && <img src={doc.url} alt={doc.name} className="block w-full h-full pointer-events-none select-none" draggable={false} />}
            {(doc.kind === 'docx' || doc.kind === 'xlsx' || doc.kind === 'pptx') && <OfficePage doc={doc} page={page} scale={scale} />}
            {rendering && <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm pointer-events-none">Loading page…</div>}
            {error && <div className="absolute inset-0 flex items-center justify-center text-red-600 text-sm p-6 text-center">{error}</div>}
            {here.map((p) => (
              <SealOverlay key={p.id} placement={p} scale={scale} src={props.sealSrc(p)} selected={p.id === selectedId}
                lockAspect={props.lockAspect || p.kind === 'header'} limits={props.limits(p)} onSelect={() => setSelectedId(p.id)}
                onGestureStart={props.onGestureStart} onChange={props.onLiveChange} onGestureEnd={props.onGestureEnd} />
            ))}
          </div>
          <p className="text-center text-xs text-muted mt-3">Drag a seal to move it · corner handles resize · top handle rotates · arrow keys nudge (Shift = 5 mm) · double-click the page to add a seal there</p>
        </div>
      </div>
    </div>
  );
}

function Thumbnails({ doc, page, setPage, placements }: { doc: Extract<LoadedDoc, { kind: 'pdf' }>; page: number; setPage: (n: number) => void; placements: Placement[] }) {
  const limit = Math.min(doc.pages.length, 80);
  return (
    <div className="w-28 shrink-0 overflow-y-auto border-r border-gold/20 p-2 space-y-2 bg-navy2/40 hidden md:block">
      {Array.from({ length: limit }, (_, i) => (
        <button key={i} onClick={() => setPage(i)} className={`block w-full rounded p-1 ${i === page ? 'bg-gold/20 ring-1 ring-gold' : 'hover:bg-white/5'}`}>
          <Thumb doc={doc} index={i} />
          <span className="block text-[11px] text-ink mt-1">{i + 1}{placements.some((p) => p.page === i) ? ' · 🔵' : ''}</span>
        </button>
      ))}
      {doc.pages.length > limit && <p className="text-[11px] text-muted">Use the page box for pages after {limit}.</p>}
    </div>
  );
}

function Thumb({ doc, index }: { doc: Extract<LoadedDoc, { kind: 'pdf' }>; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const r = renderPdfPage(doc.pdf, index, ref.current, 90 / doc.pages[index].width);
    r.promise.catch(() => {});
    return () => r.cancel();
  }, [doc, index]);
  return <canvas ref={ref} className="block mx-auto bg-white shadow" />;
}
