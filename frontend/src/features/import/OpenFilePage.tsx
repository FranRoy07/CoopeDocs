import { useCallback, useEffect, useState } from 'react';
import AppShell from '../../components/AppShell';
import { trackEvent } from '../../lib/analytics';
import {
  parseImportFile,
  parseLocalFile,
  storePendingParsedImport,
} from '../../lib/fileImport';
import { createGuestDocument, saveGuestPendingHtml } from '../../lib/guestDocuments';
import {
  subscribeLaunchFiles,
  takePendingLaunchFiles,
} from '../../lib/launchFiles';
import { takeSharedTargetFiles } from '../../lib/shareTargetStore';

export default function OpenFilePage({
  authenticated,
  authPending = false,
  onNavigate,
}: {
  authenticated: boolean;
  authPending?: boolean;
  onNavigate: (path: string, options?: { replace?: boolean }) => void;
}) {
  const [status, setStatus] = useState('Preparando archivo.');
  const [error, setError] = useState('');

  const processFile = useCallback(async (file: File) => {
    setError('');
    setStatus('Importando archivo.');
    try {
      if (authenticated) {
        let parsed;
        try {
          parsed = await parseLocalFile(file);
        } catch (localError) {
          // Fallback al backend solo para DOCX (el backend no parsea PDF ni .doc).
          if (!/\.docx$/i.test(file.name)) throw localError;
          try {
            parsed = await parseImportFile(file);
          } catch {
            throw localError;
          }
        }
        storePendingParsedImport(parsed);
        trackEvent('import_file_used', { source: 'file_handler', format: file.name.split('.').pop() ?? '' });
        setStatus('Archivo listo. Abriendo tu espacio.');
        onNavigate('/app/documentos', { replace: true });
        return;
      }
      const parsed = await parseLocalFile(file);
      const document = createGuestDocument(parsed.title, 'free');
      saveGuestPendingHtml(document.id, parsed.html);
      trackEvent('guest_doc_created', { source: 'file_handler' });
      setStatus('Archivo listo. Abriendo el editor.');
      onNavigate(`/guest/doc/${document.id}`, { replace: true });
    } catch (err) {
      setStatus('');
      setError(err instanceof Error ? err.message : 'No se pudo importar el archivo.');
    }
  }, [authenticated, onNavigate]);

  useEffect(() => {
    if (authPending) return;
    let disposed = false;
    const handleFiles = (files: File[]) => {
      if (disposed || files.length === 0) return;
      const file = files[0];
      if (file) void processFile(file);
    };
    const unsubscribe = subscribeLaunchFiles(handleFiles);
    const timer = window.setTimeout(() => {
      if (disposed) return;
      const initialFiles = takePendingLaunchFiles();
      if (initialFiles.length > 0) {
        handleFiles(initialFiles);
        return;
      }
      // Archivos recibidos por Web Share Target (Android) vía service worker.
      void takeSharedTargetFiles()
        .catch(() => [] as File[])
        .then((sharedFiles) => {
          if (disposed) return;
          if (sharedFiles.length > 0) {
            handleFiles(sharedFiles);
            return;
          }
          setStatus('');
          if (new URLSearchParams(window.location.search).get('share_error')) {
            setError('No se pudo recibir el archivo compartido. Intenta importarlo manualmente.');
          }
        });
    }, 0);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [authPending, processFile]);

  return (
    <AppShell
      onHome={() => onNavigate('/')}
      maxWidth="3xl"
      subtitle={authenticated ? 'Importar archivo' : 'Modo invitado'}
    >
      <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">Abrir un archivo con Coope Docs</h1>
        <p className="mt-2 text-sm text-slate-400">
          {authenticated
            ? 'Puedes importar MD, TXT, HTML o DOCX (hasta 2 MB) y PDF con texto (hasta 10 MB) a tu espacio.'
            : 'Sin cuenta puedes abrir TXT, MD, HTML o DOCX (hasta 2 MB) y PDF con texto (hasta 10 MB).'}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          En Android también puedes compartir un archivo con Coope Docs desde el gestor de archivos o desde otra app.
        </p>
        <label className="btn-primary btn-sm mt-5 cursor-pointer">
          Elegir archivo
          <input
            type="file"
            accept=".md,.markdown,.txt,.html,.htm,.docx,.pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void processFile(file);
            }}
          />
        </label>
        {status ? <p role="status" className="mt-4 text-sm text-slate-300">{status}</p> : null}
        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}
      </section>
    </AppShell>
  );
}
