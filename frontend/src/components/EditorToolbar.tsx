import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import ToolbarMenu from './ToolbarMenu';
import { MinusIcon, PlusIcon } from './EditorIcons';
import { FONT_SIZE_OPTIONS, parseFontSize } from '../lib/fontSize';
import { useI18n } from '../lib/i18n';

interface EditorToolbarProps {
  editor: Editor | null;
  toolbarLabel?: string;
}

export default function EditorToolbar({ editor, toolbarLabel }: EditorToolbarProps) {
  const { t } = useI18n();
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

  const headingOptions = [
    { value: 'p', label: t('editor.paragraph') },
    { value: 'h1', label: t('editor.h1') },
    { value: 'h2', label: t('editor.h2') },
    { value: 'h3', label: t('editor.h3') },
  ];
  const headingLabels: Record<string, string> = {
    p: t('editor.paragraph'),
    h1: t('editor.h1'),
    h2: t('editor.h2'),
    h3: t('editor.h3'),
  };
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

  const buttonClass = (active: boolean) => `toolbar-btn ${active ? 'toolbar-btn-active' : ''}`;

  return (
    <div
      className="no-print editor-toolbar"
      role="toolbar"
      aria-label={toolbarLabel ?? t('editor.toolbarLabel')}
    >
      <div className="editor-toolbar-row">
        <ToolbarMenu
          ariaLabel={t('editor.paragraphStyle')}
          value={heading}
          valueLabel={headingLabels[heading] ?? t('editor.paragraph')}
          options={headingOptions}
          onChange={setHeading}
          title={t('editor.paragraphStyle')}
        />
        <span className="toolbar-sep" aria-hidden="true" />
        <button
          type="button"
          className={buttonClass(false)}
          aria-label={t('editor.reduceFont')}
          title={t('editor.reduceFont')}
          onClick={() => stepFontSize(-1)}
        >
          <MinusIcon />
        </button>
        <ToolbarMenu
          ariaLabel={t('editor.fontSize')}
          value={String(currentSize)}
          valueLabel={String(currentSize)}
          options={sizeOptions}
          onChange={(value) => applyFontSize(Number(value))}
          title={t('editor.fontSize')}
        />
        <button
          type="button"
          className={buttonClass(false)}
          aria-label={t('editor.increaseFont')}
          title={t('editor.increaseFont')}
          onClick={() => stepFontSize(1)}
        >
          <PlusIcon />
        </button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(editor.isActive('bold'))} aria-pressed={editor.isActive('bold')} aria-label={t('editor.bold')} title={`${t('editor.bold')} (Ctrl+B)`} onClick={() => editor.chain().focus().toggleBold().run()}>{t('editor.bold')}</button>
        <button type="button" className={buttonClass(editor.isActive('italic'))} aria-pressed={editor.isActive('italic')} aria-label={t('editor.italic')} title={`${t('editor.italic')} (Ctrl+I)`} onClick={() => editor.chain().focus().toggleItalic().run()}>{t('editor.italic')}</button>
        <button type="button" className={buttonClass(editor.isActive('strike'))} aria-pressed={editor.isActive('strike')} aria-label={t('editor.strike')} title={t('editor.strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>{t('editor.strike')}</button>
        <button type="button" className={buttonClass(editor.isActive('code'))} aria-pressed={editor.isActive('code')} aria-label={t('editor.inlineCode')} title={t('editor.code')} onClick={() => editor.chain().focus().toggleCode().run()}>{t('editor.code')}</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(editor.isActive('bulletList'))} aria-pressed={editor.isActive('bulletList')} aria-label={t('editor.bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>{t('editor.bulletList')}</button>
        <button type="button" className={buttonClass(editor.isActive('orderedList'))} aria-pressed={editor.isActive('orderedList')} aria-label={t('editor.orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>{t('editor.orderedList')}</button>
        <button type="button" className={buttonClass(editor.isActive('blockquote'))} aria-pressed={editor.isActive('blockquote')} aria-label={t('editor.quote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>{t('editor.quote')}</button>
        <button type="button" className={buttonClass(editor.isActive('codeBlock'))} aria-pressed={editor.isActive('codeBlock')} aria-label={t('editor.codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>{t('editor.codeBlock')}</button>
        <button type="button" className={buttonClass(false)} aria-label={t('editor.horizontalRule')} onClick={() => editor.chain().focus().setHorizontalRule().run()}>{t('editor.horizontalRule')}</button>
        <button
          type="button"
          className={buttonClass(Boolean(editor.isActive('link')) || showLink)}
          aria-expanded={showLink}
          aria-label={t('editor.link')}
          onClick={() => {
            if (!showLink) setLinkUrl((editor.getAttributes('link').href as string | undefined) ?? '');
            setShowLink((value) => !value);
          }}
        >
          {t('editor.link')}
        </button>
        <button type="button" className={buttonClass(false)} aria-label={t('editor.clearFormat')} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>{t('editor.clearFormat')}</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" className={buttonClass(false)} aria-label={t('editor.undo')} disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>{t('editor.undo')}</button>
        <button type="button" className={buttonClass(false)} aria-label={t('editor.redo')} disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>{t('editor.redo')}</button>
      </div>
      {showLink ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
          <input
            aria-label={t('editor.linkUrl')}
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyLink(); } }}
            placeholder={t('editor.linkPlaceholder')}
            className="input-base max-w-sm py-1.5 text-sm"
          />
          <button type="button" className="btn-primary btn-xs" onClick={applyLink}>{t('editor.applyLink')}</button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setShowLink(false); }}
          >
            {t('editor.removeLink')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
