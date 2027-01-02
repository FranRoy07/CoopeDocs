import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type * as Y from 'yjs';
import { extractXmlText } from '../lib/importGuestDocuments';
import { useI18n } from '../lib/i18n';

/** Contador de palabras/caracteres para editores con extensión CharacterCount. */
export function EditorWordCount({ editor }: { editor: Editor | null }) {
  const { t } = useI18n();
  const [stats, setStats] = useState({ words: 0, characters: 0 });

  useEffect(() => {
    if (!editor) return;
    const read = () => {
      const storage = editor.storage.characterCount as
        | { words?: () => number; characters?: () => number }
        | undefined;
      if (typeof storage?.words !== 'function' || typeof storage.characters !== 'function') return;
      const next = { words: storage.words(), characters: storage.characters() };
      setStats((prev) =>
        prev.words === next.words && prev.characters === next.characters ? prev : next,
      );
    };
    read();
    editor.on('update', read);
    return () => {
      editor.off('update', read);
    };
  }, [editor]);

  if (!editor) return null;
  return (
    <span
      className="doc-word-count"
      title={t('doc.wordsTitle', {
        words: stats.words.toLocaleString('es'),
        characters: stats.characters.toLocaleString('es'),
      })}
    >
      {t('doc.wordsLabel', { count: stats.words.toLocaleString('es') })}
    </span>
  );
}

/** Contador desde el Y.Doc (editor invitado, donde la barra vive fuera del editor). */
export function YDocWordCount({ ydoc }: { ydoc: Y.Doc }) {
  const { t } = useI18n();
  const [text, setText] = useState('');

  useEffect(() => {
    const read = () => setText(extractXmlText(ydoc.getXmlFragment('body')));
    read();
    ydoc.on('update', read);
    return () => {
      ydoc.off('update', read);
    };
  }, [ydoc]);

  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return (
    <span
      className="doc-word-count"
      title={t('doc.wordsTitle', {
        words: words.toLocaleString('es'),
        characters: text.length.toLocaleString('es'),
      })}
    >
      {t('doc.wordsLabel', { count: words.toLocaleString('es') })}
    </span>
  );
}
