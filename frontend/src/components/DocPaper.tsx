import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import type { EditorView } from '@tiptap/pm/view';
import { DOC_PAGE_GAP, DOC_PAGE_HEIGHT, paginationPluginKey, type PageGap } from '../lib/pagination';
import { useI18n } from '../lib/i18n';

export const DOC_PAGE_HEIGHT_PX = DOC_PAGE_HEIGHT;

function sameGaps(a: PageGap[], b: PageGap[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((gap, index) => {
    const other = b[index]!;
    return (
      gap.pos === other.pos &&
      gap.page === other.page &&
      gap.kind === other.kind &&
      Math.round(gap.extra) === Math.round(other.extra) &&
      Math.round(gap.spacer) === Math.round(other.spacer)
    );
  });
}

interface LineItem {
  pos: number;
  top: number;
  height: number;
}

function collectTextLines(blockEl: HTMLElement, view: EditorView, scale = 1): LineItem[] {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  const fragments: LineItem[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const data = node.data;
    if (!data || !data.trim()) continue;
    if (node.parentElement?.closest('.doc-page-gap')) continue;
    const fullRange = document.createRange();
    fullRange.selectNodeContents(node);
    const rects = Array.from(fullRange.getClientRects())
      .filter((rect) => rect.width > 0.2 && rect.height > 0.2)
      .map((rect) => ({
        top: rect.top / scale,
        bottom: rect.bottom / scale,
        width: rect.width / scale,
        height: rect.height / scale,
      }));
    if (rects.length === 0) continue;
    const style = getComputedStyle(node.parentElement ?? blockEl);
    const lineHeight = parseFloat(style.lineHeight);
    const fallbackHeight = parseFloat(style.fontSize) * 1.4 || 20;
    const tops: number[] = [];
    for (const rect of rects) {
      if (!tops.some((existing) => Math.abs(existing - rect.top) <= 2)) tops.push(rect.top);
    }
    tops.sort((a, b) => a - b);
    for (const top of tops) {
      let low = 0;
      let high = data.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const range = document.createRange();
        range.setStart(node, mid);
        range.setEnd(node, Math.min(data.length, mid + 1));
        const rect = range.getBoundingClientRect();
        const charTop = rect.height > 0 ? rect.top / scale : top;
        if (charTop >= top - 1.5) high = mid;
        else low = mid + 1;
      }
      const offset = Math.min(low, data.length - 1);
      if (offset < 0) continue;
      let pos: number;
      try {
        pos = view.posAtDOM(node, offset);
      } catch {
        continue;
      }
      if (!Number.isFinite(pos)) continue;
      const matching = rects.filter((rect) => Math.abs(rect.top - top) <= 2);
      const rectTop = Math.min(...matching.map((rect) => rect.top));
      const rectBottom = Math.max(...matching.map((rect) => rect.bottom));
      const height = Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : Math.max(rectBottom - rectTop, fallbackHeight);
      fragments.push({ pos, top: rectTop, height });
    }
  }
  fragments.sort((a, b) => a.top - b.top || a.pos - b.pos);
  const lines: LineItem[] = [];
  for (const fragment of fragments) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - fragment.top) <= 2) {
      last.pos = Math.min(last.pos, fragment.pos);
      last.top = Math.min(last.top, fragment.top);
      last.height = Math.max(last.height, fragment.height);
    } else {
      lines.push({ ...fragment });
    }
  }
  return lines;
}

export default function DocPaper({
  children,
  editor,
  className = '',
  zoom = 100,
}: {
  children: ReactNode;
  editor?: Editor | null;
  className?: string;
  zoom?: number;
}) {
  const { t } = useI18n();
  const paperRef = useRef<HTMLDivElement | null>(null);
  const [pages, setPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!editor) return;
    const paper = paperRef.current;
    if (!paper) return;
    let frame = 0;
    let disposed = false;
    let suppressResizeUntil = 0;

    const scheduleMeasure = () => {
      if (disposed) return;
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (disposed) return;
        const element = paperRef.current;
        if (!element) return;
        const view = editor.view;
        if (!view || !view.dom.isConnected) return;
        try {
          // Con CSS zoom, getBoundingClientRect devuelve px escalados; se normaliza a px de layout.
          const rawPaperRect = element.getBoundingClientRect();
          const scale = element.offsetWidth > 0 ? rawPaperRect.width / element.offsetWidth : 1;
          const paperTop = rawPaperRect.top / scale;
          const styles = getComputedStyle(element);
          const padTop = parseFloat(styles.paddingTop) || 0;
          const padBottom = parseFloat(styles.paddingBottom) || 0;
          const usableHeight = DOC_PAGE_HEIGHT - padTop - padBottom;
          const current = paginationPluginKey.getState(editor.state)?.gaps ?? [];
          const renderedGapHeight = (gap: PageGap) =>
            Math.max(0, Math.round(gap.spacer)) + DOC_PAGE_GAP + padTop;

          const topNodes: Array<{ pos: number; size: number; dom: HTMLElement | null }> = [];
          editor.state.doc.forEach((node, offset) => {
            let dom: HTMLElement | null = null;
            try {
              const candidate = view.nodeDOM(offset);
              if (candidate instanceof HTMLElement) dom = candidate;
            } catch {
              dom = null;
            }
            topNodes.push({ pos: offset, size: node.nodeSize, dom });
          });
          const rendered = Array.from(view.dom.children).filter(
            (child): child is HTMLElement =>
              child instanceof HTMLElement && !child.classList.contains('doc-page-gap'),
          );

          const blocks: Array<{
            pos: number;
            nodeSize: number;
            dom: HTMLElement;
            top: number;
            height: number;
          }> = [];
          topNodes.forEach((item, index) => {
            const dom = item.dom ?? rendered[index] ?? null;
            if (!dom) return;
            const rect = dom.getBoundingClientRect();
            blocks.push({
              pos: item.pos,
              nodeSize: item.size,
              dom,
              top: rect.top / scale - paperTop,
              height: rect.height / scale,
            });
          });

          const existingGaps = [...current].sort((a, b) => a.pos - b.pos);
          const gapHeightAt = (pos: number) => {
            let total = 0;
            for (const gap of existingGaps) {
              if (gap.pos <= pos) total += renderedGapHeight(gap);
              else break;
            }
            return total;
          };
          const nextGaps: PageGap[] = [];
          let page = 1;
          let shift = 0;
          const pageBottom = () => (page - 1) * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + (DOC_PAGE_HEIGHT - padBottom);
          const nextContentTop = () => page * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + padTop;
          const pushGap = (pos: number, kind: PageGap['kind'], referenceTop: number) => {
            const rawSpacer = Math.max(
              0,
              nextContentTop() - referenceTop - DOC_PAGE_GAP - padTop,
            );
            const spacer = Math.max(0, Math.round(rawSpacer));
            const renderedHeight = spacer + DOC_PAGE_GAP + padTop;
            nextGaps.push({
              pos,
              page: page + 1,
              extra: renderedHeight,
              spacer,
              kind,
            });
            shift += renderedHeight;
            page += 1;
          };

          for (const block of blocks) {
            const naturalBlockTop = block.top - gapHeightAt(block.pos);
            const existingInside = existingGaps.reduce(
              (total, gap) =>
                gap.kind === 'inline' && gap.pos > block.pos && gap.pos < block.pos + block.nodeSize
                  ? total + renderedGapHeight(gap)
                  : total,
              0,
            );
            const naturalBlockHeight = Math.max(0, block.height - existingInside);
            const blockShiftedTop = naturalBlockTop + shift;
            if (naturalBlockHeight <= 0) continue;
            if (blockShiftedTop + naturalBlockHeight <= pageBottom() + 1) continue;

            const lines = collectTextLines(block.dom, view, scale)
              .map((line) => ({ ...line, top: line.top - paperTop }))
              .sort((a, b) => a.top - b.top);
            if (lines.length > 1) {
              const first = lines[0]!;
              const firstNaturalTop = first.top - gapHeightAt(first.pos);
              const firstShiftedTop = firstNaturalTop + shift;
              if (firstShiftedTop + first.height > pageBottom() + 1 && block.pos > 0) {
                const naturalLineOffset = firstNaturalTop - naturalBlockTop;
                pushGap(block.pos, 'block', naturalBlockTop + shift + naturalLineOffset);
              }
              for (const line of lines) {
                if (line.height > usableHeight) continue;
                const naturalLineTop = line.top - gapHeightAt(line.pos);
                const shiftedTop = naturalLineTop + shift;
                if (shiftedTop + line.height > pageBottom() + 1 && line.pos > block.pos) {
                  if (!nextGaps.some((gap) => gap.pos === line.pos)) {
                    pushGap(line.pos, 'inline', shiftedTop);
                  }
                }
              }
            } else if (blockShiftedTop + naturalBlockHeight > pageBottom() + 1 && block.pos > 0) {
              pushGap(block.pos, 'block', blockShiftedTop);
            }
          }

          if (!sameGaps(current, nextGaps)) {
            // Evita que el ResizeObserver del papel se realimente con los
            // widgets que acabamos de insertar y dispare un bucle de medición.
            suppressResizeUntil = performance.now() + 120;
            const tr = editor.state.tr.setMeta(paginationPluginKey, nextGaps);
            view.dispatch(tr);
          }
          setPages(nextGaps.length + 1);
        } catch {
          // La geometría puede no estar disponible durante transiciones de montaje.
        }
      });
    };

    const onTransaction = (payload: { transaction: import('@tiptap/pm/state').Transaction }) => {
      if (payload.transaction.getMeta(paginationPluginKey)) {
        setPages((paginationPluginKey.getState(editor.state)?.gaps.length ?? 0) + 1);
        return;
      }
      scheduleMeasure();
    };
    const onResize = () => scheduleMeasure();
    editor.on('transaction', onTransaction);
    window.addEventListener('resize', onResize);
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (performance.now() < suppressResizeUntil) return;
            scheduleMeasure();
          })
        : null;
    observer?.observe(paper);
    void document.fonts?.ready.then(() => scheduleMeasure());
    scheduleMeasure();

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      editor.off('transaction', onTransaction);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [editor, zoom]);

  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const updateCurrentPage = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = paperRef.current;
        if (!element) return;
        try {
          // Página visible en el centro del viewport: se actualiza también al hacer scroll.
          const viewportCenter = window.innerHeight / 2;
          const gaps = Array.from(element.querySelectorAll<HTMLElement>('.doc-page-gap-band'));
          const pageIndex = gaps.filter((gap) => gap.getBoundingClientRect().top <= viewportCenter).length;
          setCurrentPage(Math.min(pages, Math.max(1, pageIndex + 1)));
        } catch {
          // La posición puede no existir durante transiciones de estado.
        }
      });
    };
    updateCurrentPage();
    editor.on('selectionUpdate', updateCurrentPage);
    editor.on('transaction', updateCurrentPage);
    window.addEventListener('resize', updateCurrentPage);
    window.addEventListener('scroll', updateCurrentPage, { passive: true, capture: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      editor.off('selectionUpdate', updateCurrentPage);
      editor.off('transaction', updateCurrentPage);
      window.removeEventListener('resize', updateCurrentPage);
      window.removeEventListener('scroll', updateCurrentPage, true);
    };
  }, [editor, pages]);

  return (
    <div
      ref={paperRef}
      className={`doc-paper relative mx-auto w-full ${className}`}
      style={
        zoom !== 100
          ? {
              // Compensa el ancho de layout que CSS zoom divide por el factor: mantiene
              // el mismo ancho de página (y por tanto los saltos) al 50–200%.
              zoom: zoom / 100,
              width: `calc(100% * ${zoom / 100})`,
            }
          : undefined
      }
    >
      <div className="doc-paper-content relative">{children}</div>
      <div className="doc-page-badge no-print" title={t('doc.pageTitle')}>
        {t('doc.pageOf', { current: Math.min(currentPage, pages), total: pages })}
      </div>
    </div>
  );
}
