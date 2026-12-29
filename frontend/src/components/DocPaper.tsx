import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import type { Transaction } from '@tiptap/pm/state';
import { DOC_PAGE_GAP, DOC_PAGE_HEIGHT, paginationPluginKey, type PageGap } from '../lib/pagination';

export const DOC_PAGE_HEIGHT_PX = DOC_PAGE_HEIGHT;

function sameGaps(a: PageGap[], b: PageGap[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((gap, index) => {
    const other = b[index]!;
    return (
      gap.pos === other.pos &&
      gap.page === other.page &&
      Math.round(gap.extra) === Math.round(other.extra) &&
      Math.round(gap.spacer) === Math.round(other.spacer)
    );
  });
}

export default function DocPaper({
  children,
  editor,
  className = '',
}: {
  children: ReactNode;
  editor?: Editor | null;
  className?: string;
}) {
  const paperRef = useRef<HTMLDivElement | null>(null);
  const [pages, setPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!editor) return;
    const paper = paperRef.current;
    if (!paper) return;
    let frame = 0;
    let disposed = false;

    const scheduleMeasure = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (disposed) return;
        const element = paperRef.current;
        if (!element) return;
        const view = editor.view;
        if (!view || !view.dom.isConnected) return;
        try {
          const paperRect = element.getBoundingClientRect();
          const styles = getComputedStyle(element);
          const padTop = parseFloat(styles.paddingTop) || 0;
          const padBottom = parseFloat(styles.paddingBottom) || 0;
          const usableHeight = DOC_PAGE_HEIGHT - padTop - padBottom;
          const current = paginationPluginKey.getState(editor.state)?.gaps ?? [];

          const topNodes: Array<{ pos: number; dom: HTMLElement | null }> = [];
          editor.state.doc.forEach((_node, offset) => {
            let dom: HTMLElement | null = null;
            try {
              const candidate = view.nodeDOM(offset);
              if (candidate instanceof HTMLElement) dom = candidate;
            } catch {
              dom = null;
            }
            topNodes.push({ pos: offset, dom });
          });
          const rendered = Array.from(view.dom.children).filter(
            (child): child is HTMLElement =>
              child instanceof HTMLElement && !child.classList.contains('doc-page-gap'),
          );

          const blocks: Array<{ pos: number; top: number; height: number }> = [];
          topNodes.forEach((item, index) => {
            const dom = item.dom ?? rendered[index] ?? null;
            if (!dom) return;
            const rect = dom.getBoundingClientRect();
            blocks.push({
              pos: item.pos,
              top: rect.top - paperRect.top,
              height: rect.height,
            });
          });

          const previousGaps = [...current].sort((a, b) => a.pos - b.pos);
          const nextGaps: PageGap[] = [];
          let page = 1;
          let shift = 0;

          for (const block of blocks) {
            if (block.height <= 0) continue;
            const previousHeight = previousGaps
              .filter((gap) => gap.pos <= block.pos)
              .reduce((total, gap) => total + gap.extra, 0);
            const naturalTop = block.top - previousHeight;
            let shiftedTop = naturalTop + shift;
            let bottom = shiftedTop + block.height;
            let pageBottom = (page - 1) * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + (DOC_PAGE_HEIGHT - padBottom);

            if (bottom > pageBottom + 1 && block.pos > 0 && block.height <= usableHeight) {
              const nextContentTop = page * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + padTop;
              const extra = Math.max(DOC_PAGE_GAP + padTop, nextContentTop - shiftedTop);
              nextGaps.push({
                pos: block.pos,
                page: page + 1,
                extra,
                spacer: Math.max(0, extra - DOC_PAGE_GAP - padTop),
              });
              shift += extra;
              page += 1;
              shiftedTop = naturalTop + shift;
              bottom = shiftedTop + block.height;
              pageBottom = (page - 1) * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + (DOC_PAGE_HEIGHT - padBottom);
            }
            while (bottom > pageBottom + 1 && block.height > usableHeight) {
              page += 1;
              pageBottom = (page - 1) * (DOC_PAGE_HEIGHT + DOC_PAGE_GAP) + (DOC_PAGE_HEIGHT - padBottom);
            }
          }

          if (!sameGaps(current, nextGaps)) {
            const tr = editor.state.tr.setMeta(paginationPluginKey, nextGaps);
            view.dispatch(tr);
          }
          setPages(nextGaps.length + 1);
        } catch {
          // La geometría puede no estar disponible durante transiciones de montaje.
        }
      });
    };

    const onTransaction = (payload: { transaction: Transaction }) => {
      if (payload.transaction.getMeta(paginationPluginKey)) {
        setPages((paginationPluginKey.getState(editor.state)?.gaps.length ?? 0) + 1);
        return;
      }
      scheduleMeasure();
    };
    const onResize = () => scheduleMeasure();
    editor.on('transaction', onTransaction);
    window.addEventListener('resize', onResize);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => scheduleMeasure()) : null;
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
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const updateCurrentPage = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = paperRef.current;
        if (!element) return;
        try {
          const coords = editor.view.coordsAtPos(editor.state.selection.from);
          const gaps = Array.from(element.querySelectorAll<HTMLElement>('.doc-page-gap-band'));
          const pageIndex = gaps.filter((gap) => gap.getBoundingClientRect().top <= coords.top).length;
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
    return () => {
      if (frame) cancelAnimationFrame(frame);
      editor.off('selectionUpdate', updateCurrentPage);
      editor.off('transaction', updateCurrentPage);
      window.removeEventListener('resize', updateCurrentPage);
    };
  }, [editor, pages]);

  return (
    <div ref={paperRef} className={`doc-paper relative mx-auto w-full ${className}`}>
      <div className="doc-paper-content relative">{children}</div>
      <div className="doc-page-badge no-print" title="Página actual">
        Página {Math.min(currentPage, pages)} de {pages}
      </div>
    </div>
  );
}
