/** Seal design and default seal settings, kept in the browser. Documents are never stored. */
import { DEFAULT_DESIGN, type SealDesign } from './seal';

const KEY = 'mcharv-seal-generator:v1';

export interface SavedSettings {
  design: SealDesign;
  colour: string;
  opacity: number;
  rotation: number;
  sizeMm: number;
}

export const DEFAULT_SETTINGS: SavedSettings = { design: DEFAULT_DESIGN, colour: '#0000FF', opacity: 0.9, rotation: 0, sizeMm: 40 };

export function loadSettings(storage: Pick<Storage, 'getItem'> = localStorage): SavedSettings {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw) as Partial<SavedSettings>;
    return { ...DEFAULT_SETTINGS, ...s, design: { ...DEFAULT_DESIGN, ...(s.design || {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Returns an error message when the browser refuses (e.g. a very large logo). */
export function saveSettings(s: SavedSettings, storage: Pick<Storage, 'setItem'> = localStorage): string | null {
  try {
    storage.setItem(KEY, JSON.stringify(s));
    return null;
  } catch {
    return 'Could not save in this browser (the logo may be too large).';
  }
}

export function clearSettings(storage: Pick<Storage, 'removeItem'> = localStorage) {
  try { storage.removeItem(KEY); } catch { /* ignore */ }
}
