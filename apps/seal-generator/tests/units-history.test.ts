import { describe, expect, it } from 'vitest';
import { mmToPt, ptToMm, pxToPt, ptToPx, SEAL_MM } from '../src/lib/units';
import { checkpoint, commit, createHistory, redo, replace, undo } from '../src/lib/history';

describe('units', () => {
  it('converts millimetres and points', () => {
    expect(mmToPt(25.4)).toBeCloseTo(72);
    expect(ptToMm(mmToPt(40))).toBeCloseTo(40);
  });
  it('treats images as 300 DPI', () => {
    expect(pxToPt(300)).toBeCloseTo(72);
    expect(ptToPx(72)).toBeCloseTo(300);
  });
  it('has the requested seal size range', () => {
    expect(SEAL_MM).toEqual({ default: 40, min: 15, max: 100 });
  });
});

describe('undo / redo', () => {
  it('undoes and redoes committed changes', () => {
    let h = createHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(2);
    h = commit(h, 9);
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });
  it('makes a whole drag one undo step', () => {
    let h = createHistory({ x: 0 });
    h = checkpoint(h);
    for (let x = 1; x <= 50; x++) h = replace(h, { x });
    expect(h.present.x).toBe(50);
    h = undo(h);
    expect(h.present.x).toBe(0);
  });
  it('keeps at most 100 steps', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 150; i++) h = commit(h, i);
    expect(h.past.length).toBe(100);
  });
});
