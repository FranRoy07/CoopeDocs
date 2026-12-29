import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import ToolbarMenu from './ToolbarMenu';
import { MinusIcon, PlusIcon } from './EditorIcons';
import { FONT_SIZE_OPTIONS, parseFontSize } from '../lib/fontSize';

interface EditorToolbarProps {
  editor: Editor | null;
  toolbarLabel?: string;
}

const HEADING_OPTIONS = [
  { value: 'p', label: 'Párrafo' },
  { value: 'h1', label: 'Título 1' },
  { value: 'h2', label: 'Título 2' },
  { value: 'h3', label: 'Título 3' },
];

const HEADING_LABELS: Record<string, string> = {
  p: 'Párrafo',
  h1: 'Título 1',
  h2: 'Título 2',
  h3: 'Título 3',
};

export default function EditorToolbar({ editor, toolbarLabel = 'Formato del documento' }: EditorToolbarProps) {
  const [, setTick] = useState(0);
  const [showLink, setShowLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  useEffect(() => {
    if (!editor) return;
    const refresh = () => setTick((value) => value + 1);
    editor.on('transaction', refresh);
    editor.on('selectionUpdate', refresh);
    return () => {
      editor.off('transaction', refresh);
      editor.off('selectionUpdate', refresh);
    };
  }, [editor]);

  if (!editor) return null;

  const heading = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
      ? 'h2'
      : editor.isActive('heading', { level: 3 })
        ? 'h3'
        : 'p';

  const defaultSize = heading === 'h1' ? 30 : heading === 'h2' ? 24 : heading === 'h3' ? 19 : 16;
  const explicitSize = parseFontSize(editor.getAttributes('fontSize').fontSize);
  const currentSize = explicitSize ?? defaultSize;
  const sizeOptions = FONT_SIZE_OPTIONS.map((size) => ({ value: String(size), label: `${size}` }));

  const setHeading = (value: string) => {
    if (value === 'p') editor.chain().focus().setParagraph().run();
    else editor.chain().focus().toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
  };

  const applyFontSize = (size: number | null) => {
    editor.chain().focus().setFontSize(size ? `${size}px` : null).run();
  };

  const stepFontSize = (direction: -1 | 1) => {
    const sizes = FONT_SIZE_OPTIONS as readonly number[];
    let index = 0;
    for (let i = 0; i < sizes.length; i += 1) {
      if (sizes[i]! <= currentSize) index = i;
    }
    const nextIndex = Math.min(sizes.length - 1, Math.max(0, index + direction));
    applyFontSize(sizes[nextIndex] ?? currentSize);
  };

  const applyLink = () => {
    const raw = linkUrl.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setShowLink(false);
      return;
    }
    const href = /^(https?:|mailto:|tel:)/i.test(raw) ? raw : `https://${raw}`;
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setShowLink(false);
    setLinkUrl('');
  };

  const buttonClass = (active: boolean) =>
    `toolbar-btn ${active ? 'toolbar-btn-active' : ''}`;

  return (
    <div className="no-print editor-toolbar" role="toolbar" aria-label={toolbarLabel}>
      <div className="editor-toolbar-row">
        <ToolbarMenu
          ariaLabel="Estilo de párrafo"
          value={heading}
          valueLabel={HEADING_LABELS[heading] ?? 'Párrafo'}
          options={HEADING_OPTIONS}
          onChange={setHeading}
          title="Estilo de párrafo"
        />
        <span className="toolbar-sep" aria-hidden="true" />
        <button
          type="button"
          className={buttonClass(false)}
          aria-label="Reducir tamaño de letra"
          title="Reducir tamaño de letra"
          onClick={() => stepFontSize(-1)}
        >
          <MinusIcon />
        </button>
        <ToolbarMenu
          ariaLabel="Tamaño de letra"
          value={String(currentSize)}
          valueLabel={String(currentSize)}
          options={sizeOptions}
          onChange={(value) => applyFontSize(Number(value))}
          title="Tamaño de letra"
        />
        <button
          type="button"
          className={buttonClass(false)}
          aria-label="Aumentar tamaño de letra"
          title="Aumentar tamaño de letra"
          onClick={() => stepFontSize(1)}
        >
          <PlusIcon />
        </button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(editor.isActive('bold'))} aria-pressed={editor.isActive('bold')} aria-label="Negrita" title="Negrita (Ctrl+B)" onClick={() => editor.chain().focus().toggleBold().run()}>Negrita</button>
        <button type="button" className={buttonClass(editor.isActive('italic'))} aria-pressed={editor.isActive('italic')} aria-label="Cursiva" title="Cursiva (Ctrl+I)" onClick={() => editor.chain().focus().toggleItalic().run()}>Cursiva</button>
        <button type="button" className={buttonClass(editor.isActive('strike'))} aria-pressed={editor.isActive('strike')} aria-label="Tachado" title="Tachado" onClick={() => editor.chain().focus().toggleStrike().run()}>Tachado</button>
        <button type="button" className={buttonClass(editor.isActive('code'))} aria-pressed={editor.isActive('code')} aria-label="Código en línea" title="Código" onClick={() => editor.chain().focus().toggleCode().run()}>Código</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(editor.isActive('bulletList'))} aria-pressed={editor.isActive('bulletList')} aria-label="Lista" onClick={() => editor.chain().focus().toggleBulletList().run()}>Lista</button>
        <button type="button" className={buttonClass(editor.isActive('orderedList'))} aria-pressed={editor.isActive('orderedList')} aria-label="Lista numerada" onClick={() => editor.chain().focus().toggleOrderedList().run()}>Lista numerada</button>
        <button type="button" className={buttonClass(editor.isActive('blockquote'))} aria-pressed={editor.isActive('blockquote')} aria-label="Cita" onClick={() => editor.chain().focus().toggleBlockquote().run()}>Cita</button>
        <button type="button" className={buttonClass(editor.isActive('codeBlock'))} aria-pressed={editor.isActive('codeBlock')} aria-label="Bloque de código" onClick={() => editor.chain().focus().toggleCodeBlock().run()}>Bloque de código</button>
        <button type="button" className={buttonClass(false)} aria-label="Separador" onClick={() => editor.chain().focus().setHorizontalRule().run()}>Separador</button>
        <button
          type="button"
          className={buttonClass(Boolean(editor.isActive('link')) || showLink)}
          aria-expanded={showLink}
          aria-label="Enlace"
          onClick={() => {
            if (!showLink) setLinkUrl((editor.getAttributes('link').href as string | undefined) ?? '');
            setShowLink((value) => !value);
          }}
        >
          Enlace
        </button>
        <button type="button" className={buttonClass(false)} aria-label="Limpiar formato" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>Limpiar formato</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(false)} aria-label="Deshacer" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>Deshacer</button>
        <button type="button" className={buttonClass(false)} aria-label="Rehacer" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>Rehacer</button>
      </div>
      {showLink ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
          <input
            aria-label="URL del enlace"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyLink(); } }}
            placeholder="https://ejemplo.com o correo@ejemplo.com"
            className="input-base max-w-sm py-1.5 text-sm"
          />
          <button type="button" className="btn-primary btn-xs" onClick={applyLink}>Aplicar enlace</button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setShowLink(false); }}
          >
            Quitar enlace
          </button>
        </div>
      ) : null}
    </div>
  );
}
