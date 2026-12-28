const RECENT_DOCS_KEY = 'coopedocs.recentDocuments';
const FAVORITE_DOCS_KEY = 'coopedocs.favoriteDocuments';
const SAVED_SEARCHES_KEY = 'coopedocs.savedSearches';

export interface SavedSearch {
  id: string;
  label: string;
  query: string;
  collection: string;
  author: string;
  dateFrom: string;
  order: 'relevance' | 'date' | 'name' | 'visits';
}

function readStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function writeStringArray(key: string, values: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // almacenamiento no disponible
  }
}

export function loadRecentDocumentIds(): string[] {
  return readStringArray(RECENT_DOCS_KEY).slice(0, 8);
}

export function markRecentDocument(id: string): void {
  const next = [id, ...loadRecentDocumentIds().filter((item) => item !== id)].slice(0, 8);
  writeStringArray(RECENT_DOCS_KEY, next);
}

export function loadFavoriteDocumentIds(): string[] {
  return readStringArray(FAVORITE_DOCS_KEY);
}

export function toggleFavoriteDocument(id: string): string[] {
  const current = loadFavoriteDocumentIds();
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  writeStringArray(FAVORITE_DOCS_KEY, next);
  return next;
}

export function loadSavedSearches(): SavedSearch[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedSearch =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        'label' in item &&
        'query' in item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.query === 'string',
    );
  } catch {
    return [];
  }
}

export function saveSearch(search: Omit<SavedSearch, 'id' | 'label'> & { label?: string }): SavedSearch[] {
  const normalized: SavedSearch = {
    ...search,
    id: `${Date.now()}`,
    label: search.label?.trim() || search.query.trim(),
  };
  const current = loadSavedSearches().filter(
    (item) =>
      !(
        item.query === normalized.query &&
        item.collection === normalized.collection &&
        item.author === normalized.author &&
        item.dateFrom === normalized.dateFrom &&
        item.order === normalized.order
      ),
  );
  const next = [normalized, ...current].slice(0, 6);
  try {
    window.localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // almacenamiento no disponible
  }
  return next;
}

export function removeSavedSearch(id: string): SavedSearch[] {
  const next = loadSavedSearches().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // almacenamiento no disponible
  }
  return next;
}
