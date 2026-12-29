const SESSION_KEY = 'coopedocs.analytics.session';

function getSessionId(): string {
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const created =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return 'anon';
  }
}

export type AnalyticsEventName =
  | 'landing_view'
  | 'template_selected'
  | 'guest_doc_created'
  | 'guest_editor_used'
  | 'signup_started'
  | 'signup_completed'
  | 'document_created'
  | 'share_created'
  | 'public_share_viewed'
  | 'public_comment_created'
  | 'invite_link_created'
  | 'invite_link_accepted'
  | 'import_file_used';

export function trackEvent(
  name: AnalyticsEventName,
  meta?: Record<string, string | number | boolean>,
): void {
  try {
    const body = JSON.stringify({
      name,
      sessionId: getSessionId(),
      path: window.location.pathname,
      meta,
    });
    void fetch('/api/v1/analytics/events/', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => undefined);
  } catch {
    // La analítica nunca debe romper la experiencia.
  }
}
