import { useEffect, useRef, useState } from 'react';
import AppShell from '../../components/AppShell';
import { trackEvent } from '../../lib/analytics';
import {
  parseClientTextFile,
  parseImportFile,
  storePendingParsedImport,
} from '../../lib/fileImport';
import { createGuestDocument, saveGuestPendingHtml } from '../../lib/guestDocuments';

export default function OpenFilePage({
  authenticated,
  onNavigate,
}: {
  authenticated: boolean;
  onNavigate: (path: string, options?: { replace?: boolean }) => void;
}) {
  const [status, setStatus] = useState('Preparando archivo…');
  const [error, setError] = useState('');
  const processedRef = useRef(false);

  const processFile = async (file: File) => {
    setError('');
    setStatus('Importando archivo…');
    try {
      if (authenticated) {
        const parsed = await parseImportFile(file);
        storePendingParsedImport(parsed);
        trackEvent('import_file_used', { source: 'file_handler', format: file.name.split('.').pop() ?? '' });
        setStatus('Archivo listo. Abriendo tu espacio…');
        onNavigate('/app/documentos', { replace: true });
        return;
      }
      const parsed = await parseClientTextFile(file);
      const document = createGuestDocument(parsed.title, 'free');
      saveGuestPendingHtml(document.id, parsed.html);
      trackEvent('guest_doc_created', { source: 'file_handler' });
      setStatus('Archivo listo. Abriendo el editor…');
      onNavigate(`/guest/doc/${document.id}`, { replace: true });
    } catch (err) {
      setStatus('');
      setError(err instanceof Error ? err.message : 'No se pudo importar el archivo.');
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (processedRef.current) return;
      processedRef.current = true;
      const pending = (window as Window & { __coopedocsPendingFiles?: File[] }).__coopedocsPendingFiles;
      if (pending && pending.length > 0) {
        const file = pending[0];
        (window as Window & { __coopedocsPendingFiles?: File[] }).__coopedocsPendingFiles = [];
        if (file) void processFile(file);
        return;
      }
      setStatus('');
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- procesa el archivo una sola vez al montar
  }, []);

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
            ? 'Puedes importar MD, TXT, HTML o DOCX de hasta 2 MB a tu espacio.'
            : 'Sin cuenta puedes abrir TXT, MD y HTML. Para DOCX, inicia sesión.'}
        </p>
        <label className="btn-primary btn-sm mt-5 cursor-pointer">
          Elegir archivo
          <input
            type="file"
            accept=".md,.markdown,.txt,.html,.htm,.docx"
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
