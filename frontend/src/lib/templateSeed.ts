import * as Y from 'yjs';
import catalog from '../../../backend/apps/documents/templates_catalog.json';
import { getCustomTemplate } from './customTemplates';

export type TemplateKey = string;
export type TemplateAttributeType = 'text' | 'number' | 'boolean' | 'date';

export interface TemplateAttributeSeed {
  key: string;
  type?: TemplateAttributeType;
  value?: string;
}

export interface TemplateSeed {
  bodyHtml: string;
  fields?: Record<string, unknown>;
  ingredients?: Array<{ name: string; amount?: number; unit?: string; note?: string }>;
  steps?: Array<{ body: string; duration?: number }>;
  categories?: string[];
  attributes?: TemplateAttributeSeed[];
}

interface CatalogSeedShape {
  templates: Record<string, { seed?: TemplateSeed }>;
}

const catalogData = catalog as unknown as CatalogSeedShape;

const FALLBACK_SEED: TemplateSeed = { bodyHtml: '<p></p>' };

export function getTemplateSeed(templateKey?: string): TemplateSeed {
  if (!templateKey) return FALLBACK_SEED;
  const custom = getCustomTemplate(templateKey);
  if (custom) return { ...custom.seed, bodyHtml: custom.seed.bodyHtml || '<p></p>' };
  const seed = catalogData.templates[templateKey]?.seed;
  return seed ? { ...seed, bodyHtml: seed.bodyHtml || '<p></p>' } : FALLBACK_SEED;
}

export function hasTemplateSeedData(ydoc: Y.Doc): boolean {
  return (
    ydoc.getMap('fields').size > 0 ||
    ydoc.getMap('ingredients').size > 0 ||
    ydoc.getMap('steps').size > 0 ||
    ydoc.getMap('categories').size > 0 ||
    ydoc.getMap('attributes').size > 0
  );
}

export function applyTemplateSeedData(ydoc: Y.Doc, templateKey?: string): void {
  if (!templateKey || templateKey === 'free') return;
  const seed = getTemplateSeed(templateKey);
  const fields = ydoc.getMap<unknown>('fields');
  const ingredients = ydoc.getMap<Y.Map<unknown>>('ingredients');
  const steps = ydoc.getMap<Y.Map<unknown>>('steps');
  const categories = ydoc.getMap<boolean>('categories');
  const attributes = ydoc.getMap<Y.Map<unknown>>('attributes');

  ydoc.transact(() => {
    if (seed.fields) {
      Object.entries(seed.fields).forEach(([key, value]) => {
        if (!fields.has(key)) fields.set(key, value);
      });
    }
    if (seed.categories) {
      seed.categories.forEach((category) => {
        if (!categories.has(category)) categories.set(category, true);
      });
    }
    if (seed.ingredients && ingredients.size === 0) {
      seed.ingredients.forEach((ingredient, index) => {
        const item = new Y.Map<unknown>();
        item.set('order', String(index));
        item.set('amount', ingredient.amount ?? 0);
        item.set('unit', ingredient.unit ?? '');
        item.set('name', ingredient.name);
        item.set('note', ingredient.note ?? '');
        ingredients.set(`ing-${index}`, item);
      });
    }
    if (seed.steps && steps.size === 0) {
      seed.steps.forEach((step, index) => {
        const item = new Y.Map<unknown>();
        item.set('order', String(index));
        item.set('body', step.body);
        item.set('duration', step.duration ?? 0);
        steps.set(`step-${index}`, item);
      });
    }
    if (seed.attributes && attributes.size === 0) {
      seed.attributes.forEach((attribute, index) => {
        const item = new Y.Map<unknown>();
        const type = attribute.type ?? 'text';
        item.set('key', attribute.key);
        item.set('type', type);
        const fallback = type === 'number' ? 0 : type === 'boolean' ? false : attribute.value ?? '';
        const raw = attribute.value;
        const value =
          type === 'number'
            ? raw !== undefined && raw !== '' && Number.isFinite(Number(raw))
              ? Number(raw)
              : 0
            : type === 'boolean'
              ? raw === 'true'
              : raw ?? fallback;
        item.set('value', value);
        attributes.set(`attr-${index}-${attribute.key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, item);
      });
    }
  });
}
