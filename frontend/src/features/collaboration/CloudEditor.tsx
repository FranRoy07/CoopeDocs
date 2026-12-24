import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useState } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import RecipeFields from '../templates/RecipeFields';

interface CloudToken {
  documentId: string;
  wsUrl: string;
  token: string;
  expiresAt: string;
  role: string;
  readOnly: boolean;
  contentEpoch: number;
  contentSchemaVersion: number;
}

export default function CloudEditor({
  documentId,
  title,
  templateKey = 'free',
}: {
  documentId: string;
  title: string;
  templateKey?: string;
}) {
  const [ydoc] = useState(() => new Y.Doc());
  const [status, setStatus] = useState<'loading' | 'local' | 'cloud' | 'error'>('loading');
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [coverStatus, setCoverStatus] = useState('');

  useEffect(() => {
    const persistence = new IndexeddbPersistence(`coopedocs.cloud.${documentId}`, ydoc);
    let active = true;
    let hocuspocus: HocuspocusProvider | null = null;

    const connect = async () => {
      try {
        const csrf = await fetch('/api/v1/auth/csrf/', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!csrf.ok) throw new Error('CSRF unavailable');
        const csrfBody = (await csrf.json()) as { csrf_token: string };
        const response = await fetch(
          `/api/v1/documents/${documentId}/collab-token/`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'X-CSRFToken': csrfBody.csrf_token,
            },
            body: JSON.stringify({ contentSchemaVersion: 1 }),
          },
        );
        if (!response.ok) throw new Error('Collaboration access denied');
        const tokenBody = (await response.json()) as CloudToken;
        if (!active) return;
        setReadOnly(tokenBody.readOnly);
        ydoc.getText('title').insert(0, ydoc.getText('title').length === 0 ? title : '');

        hocuspocus = new HocuspocusProvider({
          url: tokenBody.wsUrl,
          name: documentId,
          document: ydoc,
          token: tokenBody.token,
          onSynced: () => setStatus('cloud'),
          onStatus: ({ status: providerStatus }) => {
            if (providerStatus === 'connected') setStatus((current) => current === 'cloud' ? current : 'local');
          },
          onAuthenticationFailed: () => setStatus('error'),
          onStateless: ({ payload }) => {
            try {
              const message = JSON.parse(payload) as {
                type?: string;
                readOnly?: boolean;
                revision?: number;
              };
              if (message.type === 'role-changed') {
                setReadOnly(Boolean(message.readOnly));
              }
              if (message.type === 'persisted') {
                setStatus('cloud');
              }
            } catch {
              // Ignore unrecognized stateless messages.
            }
          },
        });
        hocuspocus.setAwarenessField('user', {
          id: 'local',
          name: 'Usuario',
          color: '#2563EB',
        });
        setProvider(hocuspocus);
      } catch {
        if (active) setStatus('error');
      }
    };

    void connect();
    return () => {
      active = false;
      hocuspocus?.destroy();
      persistence.destroy();
      ydoc.destroy();
    };
  }, [documentId, title, ydoc]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
      }),
      Collaboration.configure({
        document: ydoc,
        field: 'body',
      }),
      ...(provider
        ? [
            CollaborationCaret.configure({
              provider,
              user: {
                name: 'Usuario',
                color: '#2563EB',
              },
            }),
          ]
        : []),
    ],
    editable: !readOnly,
    immediatelyRender: false,
  });

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setCoverStatus('Formato no permitido.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverStatus('La portada supera los 5 MB.');
      return;
    }
    setCoverStatus('Preparando portada…');
    try {
      const csrf = await fetch('/api/v1/auth/csrf/', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!csrf.ok) throw new Error('CSRF unavailable');
      const csrfBody = (await csrf.json()) as { csrf_token: string };
      const uploadRequest = await fetch(
        `/api/v1/documents/${documentId}/cover/upload/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfBody.csrf_token,
          },
          body: JSON.stringify({
            mime_type: file.type,
            size: file.size,
            alt_text: `Portada de ${title}`,
          }),
        },
      );
      if (!uploadRequest.ok) throw new Error('Upload request failed');
      const uploadBody = (await uploadRequest.json()) as {
        assetId: string;
        uploadUrl: string;
      };
      const upload = await fetch(uploadBody.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!upload.ok) throw new Error('Object upload failed');
      const confirm = await fetch(
        `/api/v1/assets/${uploadBody.assetId}/confirm/`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
            'X-CSRFToken': csrfBody.csrf_token,
          },
        },
      );
      if (!confirm.ok) throw new Error('Cover confirmation failed');
      setCoverStatus('Portada subida y confirmada.');
    } catch {
      setCoverStatus('No se pudo subir la portada.');
    }
  };

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <span className="text-xs text-slate-400">
          {status === 'cloud'
            ? 'Guardado en la nube'
            : status === 'local'
              ? 'Guardado en este dispositivo'
              : status === 'error'
                ? 'No se pudo sincronizar'
                : 'Conectando…'}
        </span>
      </header>
      {readOnly ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">
          Este documento está en solo lectura para tu rol o versión de esquema.
        </p>
      ) : null}
      <div className="overflow-hidden rounded-2xl border border-slate-800">
        <EditorContent editor={editor} className="min-h-[420px] px-6 py-5" />
      </div>
      {templateKey === 'cooking' ? (
        <div className="mt-6">
          <label className="mb-5 block rounded-2xl border border-slate-800 p-4 text-sm text-slate-300">
            Portada de la receta
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={readOnly}
              onChange={(event) => void uploadCover(event.target.files?.[0])}
              className="mt-3 block w-full text-sm"
            />
            {coverStatus ? <span className="mt-2 block text-xs text-slate-400">{coverStatus}</span> : null}
          </label>
          <RecipeFields ydoc={ydoc} readOnly={readOnly} />
        </div>
      ) : null}
    </main>
  );
}
