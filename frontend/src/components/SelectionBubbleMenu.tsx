import { useState } from 'react';
import { BubbleMenu } from '@tiptap/react/menus';
import type { Editor } from '@tiptap/react';

interface SelectionBubbleMenuProps {
  editor: Editor | null;
  readOnly?: boolean;
  canComment?: boolean;
  onComment?: () => void;
}

export default function SelectionBubbleMenu({
  editor,
  readOnly = false,
  canComment = false,
  onComment,
}: SelectionBubbleMenuProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');

  if (!editor) return null;

  const applyLink = () => {
    const href = linkValue.trim();
    if (!href) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const safeHref = /^(https?:|mailto:)/i.test(href) ? href : `https://${href}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: safeHref }).run();
    }
    setLinkOpen(false);
  };

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: 'top', offset: 8 }}
      shouldShow={({ editor: current, from, to }) =>
        from !== to &&
        !current.isActive('image') &&
        !current.isActive('codeBlock') &&
        !current.isActive('code') &&
        !(readOnly && !(canComment && onComment)) &&
        !current.state.selection.empty
      }
    >
      <div
        className="doc-bubble-menu no-print"
        role="toolbar"
        aria-label="Formato de selección"
        onMouseDown={(event) => {
          // Evita perder la selección al pulsar botones del menú.
          if ((event.target as HTMLElement).tagName !== 'INPUT') event.preventDefault();
        }}
      >
        {!readOnly ? (
          <>
            <button
              type="button"
              className={editor.isActive('bold') ? 'is-active' : ''}
              aria-label="Negrita"
              aria-pressed={editor.isActive('bold')}
              title="Negrita"
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              B
            </button>
            <button
              type="button"
              className={editor.isActive('italic') ? 'is-active' : ''}
              aria-label="Cursiva"
              aria-pressed={editor.isActive('italic')}
              title="Cursiva"
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              I
            </button>
            <button
              type="button"
              className={editor.isActive('strike') ? 'is-active' : ''}
              aria-label="Tachado"
              aria-pressed={editor.isActive('strike')}
              title="Tachado"
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              S
            </button>
            <button
              type="button"
              className={editor.isActive('link') ? 'is-active' : ''}
              aria-label="Enlace"
              aria-pressed={editor.isActive('link')}
              title="Enlace"
              onClick={() => {
                const current = editor.getAttributes('link').href;
                setLinkValue(typeof current === 'string' ? current : '');
                setLinkOpen((value) => !value);
              }}
            >
              🔗
            </button>
          </>
        ) : null}
        {canComment && onComment ? (
          <button type="button" aria-label="Comentar selección" title="Comentar" onClick={onComment}>
            💬
          </button>
        ) : null}
        {linkOpen && !readOnly ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              applyLink();
            }}
          >
            <input
              aria-label="URL del enlace"
              value={linkValue}
              onChange={(event) => setLinkValue(event.target.value)}
              placeholder="https://…"
              className="w-40 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
              autoFocus
            />
            <button type="submit" aria-label="Aplicar enlace" title="Aplicar enlace">
              ✓
            </button>
          </form>
        ) : null}
      </div>
    </BubbleMenu>
  );
}
