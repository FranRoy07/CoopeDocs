import catalog from '../../../backend/apps/documents/templates_catalog.json';
import { getCustomTemplate } from './customTemplates';

export interface TemplateFieldColumn {
  key: string;
  label: string;
}

export interface TemplateFieldSpec {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date' | 'boolean' | 'select' | 'tags' | 'checklist' | 'table';
  options?: string[];
  columns?: TemplateFieldColumn[];
  min?: number;
  max?: number;
  placeholder?: string;
}

export interface TemplateCard {
  key: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  sampleTitle: string;
  fields: TemplateFieldSpec[];
  isCustom?: boolean;
}

interface CatalogTemplate {
  name: string;
  description: string;
  icon: string;
  category: string;
  sampleTitle: string;
  fields?: TemplateFieldSpec[];
}

interface CatalogShape {
  version: number;
  templates: Record<string, CatalogTemplate>;
}

const catalogData = catalog as unknown as CatalogShape;

export const TEMPLATE_CATALOG_VERSION = catalogData.version;
export const TEMPLATE_DEFINITIONS = catalogData.templates;

export const TEMPLATE_CARDS: TemplateCard[] = Object.entries(catalogData.templates).map(
  ([key, item]) => ({
    key,
    name: item.name,
    description: item.description,
    icon: item.icon,
    category: item.category,
    sampleTitle: item.sampleTitle,
    fields: item.fields ?? [],
  }),
);

export function getTemplateFields(templateKey?: string): TemplateFieldSpec[] {
  if (!templateKey) return [];
  const custom = getCustomTemplate(templateKey);
  if (custom) return custom.fields;
  return catalogData.templates[templateKey]?.fields ?? [];
}

export function hasTemplateFields(templateKey?: string): boolean {
  return getTemplateFields(templateKey).length > 0;
}

export const WIKI_TEMPLATE_KEYS = new Set([
  'wiki',
  'game-guide',
  'product-catalog',
  'student-notes',
  'project-brief',
  'reading-journal',
  'budget',
  'habit-tracker',
]);

export const TEMPLATE_CATEGORIES = Array.from(new Set(TEMPLATE_CARDS.map((card) => card.category)));

const RECENT_TEMPLATES_KEY = 'coopedocs.recentTemplates';
const FAVORITE_TEMPLATES_KEY = 'coopedocs.favoriteTemplates';

function readTemplateKeys(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && TEMPLATE_CARDS.some((card) => card.key === item))
      .slice(0, 8);
  } catch {
    return [];
  }
}

function writeTemplateKeys(key: string, values: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // almacenamiento no disponible
  }
}

export function loadRecentTemplates(): string[] {
  return readTemplateKeys(RECENT_TEMPLATES_KEY);
}

export function recordRecentTemplate(key: string): void {
  if (!TEMPLATE_CARDS.some((card) => card.key === key)) return;
  writeTemplateKeys(RECENT_TEMPLATES_KEY, [key, ...loadRecentTemplates().filter((item) => item !== key)].slice(0, 6));
}

export function loadFavoriteTemplates(): string[] {
  return readTemplateKeys(FAVORITE_TEMPLATES_KEY);
}

export function toggleFavoriteTemplate(key: string): string[] {
  const current = loadFavoriteTemplates();
  const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
  writeTemplateKeys(FAVORITE_TEMPLATES_KEY, next);
  return next;
}
