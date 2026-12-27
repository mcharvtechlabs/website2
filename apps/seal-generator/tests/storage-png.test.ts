import { describe, expect, it } from 'vitest';
import { clearSettings, DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/lib/storage';
import { crc32, setPngDpi } from '../src/lib/raster';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('saved settings', () => {
  it('returns defaults when nothing is saved or the data is broken', () => {
    const s = memory();
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    s.setItem('mcharv-seal-generator:v1', '{not json');
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
  });
  it('saves and loads the seal design', () => {
    const s = memory();
    const mine = { ...DEFAULT_SETTINGS, colour: '#FF0000', sizeMm: 55, design: { ...DEFAULT_SETTINGS.design, companyName: 'X LTD' } };
    expect(saveSettings(mine, s)).toBeNull();
    expect(loadSettings(s)).toMatchObject({ colour: '#FF0000', sizeMm: 55, design: { companyName: 'X LTD' } });
    clearSettings(s);
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
  });
  it('only ever stores settings, never documents', () => {
    const s = memory();
    saveSettings(DEFAULT_SETTINGS, s);
    expect([...s.m.keys()]).toEqual(['mcharv-seal-generator:v1']);
    expect(Object.keys(JSON.parse(s.m.get('mcharv-seal-generator:v1')!)).sort()).toEqual(['colour', 'design', 'letterhead', 'opacity', 'rotation', 'sizeMm']);
  });
});

// A 1x1 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

describe('PNG size tag', () => {
  it('computes CRC-32 correctly', () => {
    expect(crc32(new TextEncoder().encode('123456789')) >>> 0).toBe(0xcbf43926);
  });
  it('adds a pHYs chunk after IHDR so Word and Excel insert the seal at its real size', () => {
    const out = setPngDpi(PNG, 600);
    expect(out.length).toBe(PNG.length + 21);
    const view = new DataView(out.buffer, out.byteOffset);
    expect(new TextDecoder().decode(out.slice(37, 41))).toBe('pHYs');
    expect(view.getUint32(41)).toBe(Math.round(600 / 0.0254)); // pixels per metre
    expect(out[49]).toBe(1); // unit: metre
    expect(view.getUint32(50) >>> 0).toBe(crc32(out.slice(37, 50)) >>> 0);
    // Doing it twice replaces the tag instead of adding a second one
    expect(setPngDpi(out, 300).length).toBe(out.length);
  });
});
