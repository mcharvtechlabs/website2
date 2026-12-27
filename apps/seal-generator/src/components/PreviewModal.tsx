import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFJS_OPTIONS, renderPdfPage } from '../lib/documents';

type Preview = { kind: 'pdf'; bytes: Uint8Array } | { kind: 'image'; url: string };

/** Shows the exported file itself (re-opened from the bytes), so what you see is what downloads. */
export function PreviewModal({ preview, onClose, onDownload }: { preview: Preview; onClose: () => void; onDownload: () => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (preview.kind !== 'pdf') return;
    // PDF.js takes ownership of the buffer, so give it a copy
    const task = pdfjs.getDocument({ ...PDFJS_OPTIONS, data: preview.bytes.slice() });
    task.promise.then(setPdf).catch((e) => setError(e.message));
    return () => { task.destroy().catch(() => {}); };
  }, [preview]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex flex-col" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex items-center gap-3 px-5 py-3 bg-navy2 border-b border-gold/20">
        <h2 className="font-display font-bold uppercase tracking-wider text-cream text-lg">Preview of the stamped file</h2>
        <div className="flex-1" />
        <button className="btn btn-primary btn-sm" onClick={onDownload}>⬇ Download</button>
        <button className="btn btn-sm" onClick={onClose}>Close</button>
      </div>
      <div className="flex-1 overflow-auto p-6 space-y-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        {preview.kind === 'image' && <img src={preview.url} alt="Preview" className="mx-auto max-w-full shadow-2xl bg-white" />}
        {error && <p className="text-red-300 text-center">The preview could not be shown: {error}</p>}
        {pdf && Array.from({ length: Math.min(pdf.numPages, 50) }, (_, i) => <PreviewPage key={i} pdf={pdf} index={i} />)}
        {pdf && pdf.numPages > 50 && <p className="text-center text-muted text-sm">The first 50 of {pdf.numPages} pages are shown; the download has them all.</p>}
      </div>
    </div>
  );
}

function PreviewPage({ pdf, index }: { pdf: PDFDocumentProxy; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    let job: { cancel: () => void } | null = null;
    pdf.getPage(index + 1).then((page) => {
      if (!ref.current) return;
      const w = page.getViewport({ scale: 1 }).width;
      const scale = Math.min(1.6, (Math.min(window.innerWidth, 1100) - 80) / w);
      const r = renderPdfPage(pdf, index, ref.current, scale);
      r.promise.catch(() => {});
      job = r;
    });
    return () => job?.cancel();
  }, [pdf, index]);
  return (
    <div className="text-center">
      <canvas ref={ref} className="mx-auto shadow-2xl bg-white" />
      <span className="text-xs text-muted">Page {index + 1}</span>
    </div>
  );
}
