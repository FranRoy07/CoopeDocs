const ZOOM_STORAGE_KEY = 'coopedocs.zoom';

export const MIN_DOC_ZOOM = 50;
export const MAX_DOC_ZOOM = 200;
export const DOC_ZOOM_STEP = 10;

export function clampDocZoom(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.min(MAX_DOC_ZOOM, Math.max(MIN_DOC_ZOOM, Math.round(value)));
}

export function loadDocZoom(): number {
  try {
    const raw = window.localStorage.getItem(ZOOM_STORAGE_KEY);
    if (raw === null) return 100;
    return clampDocZoom(Number(raw));
  } catch {
    return 100;
  }
}

export function saveDocZoom(value: number): void {
  try {
    window.localStorage.setItem(ZOOM_STORAGE_KEY, String(clampDocZoom(value)));
  } catch {
    // Ignorar errores de almacenamiento.
  }
}
