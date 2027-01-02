import { DOC_ZOOM_STEP, MAX_DOC_ZOOM, MIN_DOC_ZOOM, clampDocZoom } from '../lib/docZoom';

export default function ZoomControl({
  zoom,
  onChange,
}: {
  zoom: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="doc-zoom-control" role="group" aria-label="Zoom del documento">
      <button
        type="button"
        aria-label="Reducir zoom"
        title="Reducir zoom"
        disabled={zoom <= MIN_DOC_ZOOM}
        onClick={() => onChange(clampDocZoom(zoom - DOC_ZOOM_STEP))}
      >
        −
      </button>
      <span role="status" aria-live="polite" className="doc-zoom-value">
        {zoom}%
      </span>
      <button
        type="button"
        aria-label="Aumentar zoom"
        title="Aumentar zoom"
        disabled={zoom >= MAX_DOC_ZOOM}
        onClick={() => onChange(clampDocZoom(zoom + DOC_ZOOM_STEP))}
      >
        +
      </button>
      <button
        type="button"
        aria-label="Restablecer zoom al 100%"
        onClick={() => onChange(100)}
        disabled={zoom === 100}
        title="Restablecer zoom al 100%"
      >
        ↺
      </button>
    </div>
  );
}
