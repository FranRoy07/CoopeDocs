import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { TEMPLATE_CARDS, getTemplateFields } from './templateCatalog';
import { applyTemplateSeedData, getTemplateSeed } from './templateSeed';

describe('catálogo único de plantillas', () => {
  it('incluye las 26 plantillas con metadata y campos tipados', () => {
    expect(TEMPLATE_CARDS.length).toBeGreaterThanOrEqual(26);
    const keys = new Set(TEMPLATE_CARDS.map((card) => card.key));
    expect(keys.has('budget')).toBe(true);
    expect(keys.has('inventory')).toBe(true);
    expect(keys.has('assembly-minutes')).toBe(true);
    expect(TEMPLATE_CARDS.every((card) => card.name && card.description && card.category)).toBe(true);
    expect(getTemplateFields('meeting-notes').map((field) => field.key)).toContain('date');
    const items = getTemplateFields('inventory').find((field) => field.key === 'items');
    expect(items?.type).toBe('table');
    expect(items?.columns?.map((column) => column.key)).toEqual([
      'product',
      'quantity',
      'unit',
      'minimum',
    ]);
  });

  it('aplica seeds estructurados a Yjs para plantillas nuevas y existentes', () => {
    const ydoc = new Y.Doc();
    applyTemplateSeedData(ydoc, 'inventory');
    const fields = ydoc.getMap<unknown>('fields');
    expect(fields.get('location')).toBe('');
    const rows = fields.get('items');
    expect(Array.isArray(rows)).toBe(true);
    expect((rows as Array<Record<string, unknown>>)[0]?.product).toBe('');
    expect(getTemplateSeed('cooking').ingredients).toHaveLength(3);
    expect(getTemplateSeed('cooking').fields).toMatchObject({ servings: 4 });
    expect(getTemplateSeed('task-list').fields?.tasks).toBeTruthy();
    ydoc.destroy();
  });
});
