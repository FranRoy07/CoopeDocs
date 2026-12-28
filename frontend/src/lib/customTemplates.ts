import type { TemplateCard, TemplateFieldSpec } from './templateCatalog';

const CUSTOM_TEMPLATES_KEY = 'coopedocs.customTemplates';

export interface CustomTemplateRecord {
  key: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  sampleTitle: string;
  fields: TemplateFieldSpec[];
  seed: {
    bodyHtml: string;
    fields?: Record<string, unknown>;
    categories?: string[];
    ingredients?: Array<{ name: string; amount?: number; unit?: string; note?: string }>;
    steps?: Array<{ body: string; duration?: number }>;
  };
}

export function loadCustomTemplates(): CustomTemplateRecord[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomTemplateRecord =>
        typeof item === 'object' &&
        item !== null &&
        'key' in item &&
        'name' in item &&
        'fields' in item &&
        'seed' in item &&
        typeof item.key === 'string' &&
        typeof item.name === 'string',
    );
  } catch {
    return [];
  }
}

function persist(records: CustomTemplateRecord[]): void {
  try {
    window.localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(records));
  } catch {
    // almacenamiento no disponible
  }
}

export function getCustomTemplate(key?: string): CustomTemplateRecord | undefined {
  if (!key) return undefined;
  return loadCustomTemplates().find((item) => item.key === key);
}

export function loadCustomTemplateCards(): TemplateCard[] {
  return loadCustomTemplates().map((item) => ({
    key: item.key,
    name: item.name,
    description: item.description,
    icon: item.icon,
    category: item.category,
    sampleTitle: item.sampleTitle,
    fields: item.fields,
    isCustom: true,
  }));
}

export function saveCustomTemplate(
  input: Omit<CustomTemplateRecord, 'key'> & { key?: string },
): CustomTemplateRecord {
  const record: CustomTemplateRecord = {
    ...input,
    key: input.key ?? `custom-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
  };
  const current = loadCustomTemplates().filter((item) => item.key !== record.key);
  persist([record, ...current].slice(0, 20));
  return record;
}

export function removeCustomTemplate(key: string): void {
  persist(loadCustomTemplates().filter((item) => item.key !== key));
}
