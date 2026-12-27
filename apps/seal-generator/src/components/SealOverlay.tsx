import { useRef } from 'react';
import type { Placement } from '../lib/coords';

interface Props {
  placement: Placement;
  /** CSS pixels per point */
  scale: number;
  src: string;
  selected: boolean;
  lockAspect: boolean;
  onSelect: () => void;
  /** Called once when a drag/resize/rotate starts (one undo step per gesture) */
  onGestureStart: () => void;
  onChange: (next: Placement) => void;
  onGestureEnd: () => void;
  limits: { minW: number; maxW: number; minH: number; maxH: number };
}

type Gesture =
  | { kind: 'move'; sx: number; sy: number; start: Placement }
  | { kind: 'resize'; start: Placement; cx: number; cy: number; startDist: number }
  | { kind: 'rotate'; start: Placement; cx: number; cy: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One seal on the page: drag to move, corner handles to resize, top handle to rotate. */
export function SealOverlay({ placement: p, scale, src, selected, lockAspect, onSelect, onGestureStart, onChange, onGestureEnd, limits }: Props) {
  const gesture = useRef<Gesture | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const centreOnScreen = () => {
    const r = boxRef.current!.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  };

  const begin = (e: React.PointerEvent, g: Gesture) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    onGestureStart();
    gesture.current = g;
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'move') {
      onChange({ ...g.start, x: g.start.x + (e.clientX - g.sx) / scale, y: g.start.y + (e.clientY - g.sy) / scale });
    } else if (g.kind === 'resize') {
      // Resizes around the centre; with the aspect locked, by distance from the centre
      const s = g.start;
      if (lockAspect) {
        const k = Math.hypot(e.clientX - g.cx, e.clientY - g.cy) / Math.max(1, g.startDist);
        let w = clamp(s.w * k, limits.minW, limits.maxW);
        let h = (w * s.h) / s.w;
        if (h > limits.maxH) { h = limits.maxH; w = (h * s.w) / s.h; }
        onChange({ ...s, w, h, x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2 });
      } else {
        const a = (-s.rotation * Math.PI) / 180; // into the seal's own frame
        const dx = e.clientX - g.cx, dy = e.clientY - g.cy;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        const w = clamp((2 * Math.abs(lx)) / scale, limits.minW, limits.maxW);
        const h = clamp((2 * Math.abs(ly)) / scale, limits.minH, limits.maxH);
        onChange({ ...s, w, h, x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2 });
      }
    } else {
      let deg = (Math.atan2(e.clientY - g.cy, e.clientX - g.cx) * 180) / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      onChange({ ...g.start, rotation: Math.round(((deg % 360) + 360) % 360) });
    }
  };

  const end = () => {
    if (gesture.current) { gesture.current = null; onGestureEnd(); }
  };

  const corner = (pos: string, cursor: string) => (
    <span
      className={`absolute w-3 h-3 bg-white border-2 border-gold rounded-sm ${pos}`}
      style={{ cursor }}
      onPointerDown={(e) => { const c = centreOnScreen(); begin(e, { kind: 'resize', start: p, ...c, startDist: Math.hypot(e.clientX - c.cx, e.clientY - c.cy) }); }}
      onPointerMove={onMove}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );

  return (
    <div
      ref={boxRef}
      role="button"
      aria-label="Company seal: drag to move"
      tabIndex={0}
      className={`absolute select-none touch-none ${selected ? 'outline outline-2 outline-dashed outline-gold' : 'hover:outline hover:outline-1 hover:outline-gold/60'}`}
      style={{ left: p.x * scale, top: p.y * scale, width: p.w * scale, height: p.h * scale, transform: `rotate(${p.rotation}deg)`, cursor: 'move' }}
      onPointerDown={(e) => begin(e, { kind: 'move', sx: e.clientX, sy: e.clientY, start: p })}
      onPointerMove={onMove}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <img src={src} alt="" draggable={false} className="w-full h-full pointer-events-none" style={{ opacity: p.opacity, mixBlendMode: 'multiply' }} />
      {selected && (
        <>
          {corner('-left-1.5 -top-1.5', 'nwse-resize')}
          {corner('-right-1.5 -top-1.5', 'nesw-resize')}
          {corner('-left-1.5 -bottom-1.5', 'nesw-resize')}
          {corner('-right-1.5 -bottom-1.5', 'nwse-resize')}
          <span className="absolute left-1/2 -top-7 w-px h-5 bg-gold -translate-x-1/2 pointer-events-none" />
          <span
            title="Drag to rotate (Shift: 15° steps)"
            className="absolute left-1/2 -top-10 w-4 h-4 -translate-x-1/2 rounded-full bg-gold border-2 border-white"
            style={{ cursor: 'grab' }}
            onPointerDown={(e) => begin(e, { kind: 'rotate', start: p, ...centreOnScreen() })}
            onPointerMove={onMove}
            onPointerUp={end}
            onPointerCancel={end}
          />
        </>
      )}
    </div>
  );
}
