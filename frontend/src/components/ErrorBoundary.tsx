import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Error de interfaz no controlado:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
        <section className="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b7cbbd]">Coope Docs</p>
          <h1 className="mt-3 text-2xl font-semibold">Algo salió mal al mostrar esta pantalla</h1>
          <p className="mt-3 text-sm text-slate-300">
            Tus documentos guardados no se pierden. Puedes recargar la aplicación o volver al inicio.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={() => window.location.reload()}>
              Recargar aplicación
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => { window.location.href = '/'; }}
            >
              Volver al inicio
            </button>
          </div>
        </section>
      </main>
    );
  }
}
