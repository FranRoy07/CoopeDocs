export interface AppHistoryState {
  app?: boolean;
  depth?: number;
  [key: string]: unknown;
}

export function currentHistoryState(): AppHistoryState {
  const state = window.history.state;
  return typeof state === 'object' && state !== null ? (state as AppHistoryState) : {};
}

export function currentAppDepth(): number {
  const depth = currentHistoryState().depth;
  return typeof depth === 'number' && Number.isFinite(depth) && depth > 0 ? depth : 0;
}

export function navigateTo(
  path: string,
  options: { replace?: boolean; state?: Record<string, unknown> } = {},
): void {
  const depth = currentAppDepth();
  const nextDepth = options.replace ? depth : depth + 1;
  const nextState: AppHistoryState = {
    ...options.state,
    app: true,
    depth: nextDepth,
  };
  if (options.replace) {
    window.history.replaceState(nextState, '', path);
  } else {
    window.history.pushState(nextState, '', path);
  }
}

/** Vuelve atrás si la navegación ocurrió dentro de la app; si no, navega al destino indicado. */
export function goBackOr(
  fallbackPath: string,
  navigate: (path: string, options?: { replace?: boolean }) => void,
): void {
  if (currentAppDepth() > 0) {
    window.history.back();
  } else {
    navigate(fallbackPath, { replace: true });
  }
}
