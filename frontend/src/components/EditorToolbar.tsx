import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';

interface EditorToolbarProps {
  editor: Editor | null;
  toolbarLabel?: string;
}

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

  const setHeading = (value: string) => {
    if (value === 'p') editor.chain().focus().setParagraph().run();
    else editor.chain().focus().toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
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
    `btn-ghost btn-xs ${active ? 'border-[var(--app-accent)] text-[var(--app-accent)]' : ''}`;

  return (
    <div className="no-print rounded-2xl border border-slate-800 bg-slate-900/60 p-3" role="toolbar" aria-label={toolbarLabel}>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Estilo de párrafo"
          value={heading}
          onChange={(event) => setHeading(event.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="p">Párrafo</option>
          <option value="h1">Título 1</option>
          <option value="h2">Título 2</option>
          <option value="h3">Título 3</option>
        </select>
        <button type="button" className={buttonClass(editor.isActive('bold'))} aria-pressed={editor.isActive('bold')} aria-label="Negrita" title="Negrita (Ctrl+B)" onClick={() => editor.chain().focus().toggleBold().run()}>Negrita</button>
        <button type="button" className={buttonClass(editor.isActive('italic'))} aria-pressed={editor.isActive('italic')} aria-label="Cursiva" title="Cursiva (Ctrl+I)" onClick={() => editor.chain().focus().toggleItalic().run()}>Cursiva</button>
        <button type="button" className={buttonClass(editor.isActive('strike'))} aria-pressed={editor.isActive('strike')} aria-label="Tachado" title="Tachado" onClick={() => editor.chain().focus().toggleStrike().run()}>Tachado</button>
        <button type="button" className={buttonClass(editor.isActive('code'))} aria-pressed={editor.isActive('code')} aria-label="Código en línea" title="Código" onClick={() => editor.chain().focus().toggleCode().run()}>Código</button>
        <button type="button" className={buttonClass(editor.isActive('bulletList'))} aria-pressed={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>Lista</button>
        <button type="button" className={buttonClass(editor.isActive('orderedList'))} aria-pressed={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>Lista numerada</button>
        <button type="button" className={buttonClass(editor.isActive('blockquote'))} aria-pressed={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>Cita</button>
        <button type="button" className={buttonClass(editor.isActive('codeBlock'))} aria-pressed={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>Bloque de código</button>
        <button type="button" className={buttonClass(false)} onClick={() => editor.chain().focus().setHorizontalRule().run()}>Separador</button>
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
        <button type="button" className={buttonClass(false)} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>Limpiar formato</button>
        <button type="button" className="btn-ghost btn-xs" aria-label="Deshacer" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>Deshacer</button>
        <button type="button" className="btn-ghost btn-xs" aria-label="Rehacer" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>Rehacer</button>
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
