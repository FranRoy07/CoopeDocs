import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';

export const DOC_PAGE_HEIGHT = 1123;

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
    const element = paperRef.current;
    if (!element) return;
    const updatePages = () => {
      const height = element.scrollHeight;
      setPages(Math.max(1, Math.ceil(height / DOC_PAGE_HEIGHT)));
    };
    updatePages();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updatePages);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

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
          const rect = element.getBoundingClientRect();
          const y = coords.top - rect.top;
          const page = Math.min(pages, Math.max(1, Math.floor(y / DOC_PAGE_HEIGHT) + 1));
          setCurrentPage(page);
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
      {Array.from({ length: Math.max(0, pages - 1) }).map((_, index) => (
        <div
          key={index}
          className="doc-page-break no-print"
          style={{ top: (index + 1) * DOC_PAGE_HEIGHT }}
          aria-hidden="true"
        >
          <span>Página {index + 2}</span>
        </div>
      ))}
      <div className="doc-paper-content relative z-10">{children}</div>
      <div className="doc-page-badge no-print" title="Página actual">
        Página {Math.min(currentPage, pages)} de {pages}
      </div>
    </div>
  );
}
