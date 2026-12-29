import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import CollectionDesigner from './CollectionDesigner';
import {
  designConfigSchema,
  effectiveConfig,
  moveDesignItem,
  type CollectionDesign,
  type TemplateSpec,
} from './designerModel';
import WikiFields from '../templates/WikiFields';

const TEMPLATE: TemplateSpec = {
  key: 'wiki',
  name: 'Wiki de videojuegos',
  version: 1,
  themes: ['plain', 'warm'],
  layouts: ['wiki-default', 'wiki-wide'],
  components: ['title', 'body', 'character-sheet', 'relation-list'],
  defaultTheme: 'plain',
  defaultLayout: 'wiki-default',
  componentSpecs: [
    {
      key: 'title',
      name: 'Título',
      scope: 'item',
      required: true,
      defaultEnabled: true,
      fields: ['title'],
      settingsSchema: {},
    },
    {
      key: 'body',
      name: 'Cuerpo de texto',
      scope: 'item',
      required: true,
      defaultEnabled: true,
      fields: ['bodyText'],
      settingsSchema: {},
    },
    {
      key: 'character-sheet',
      name: 'Ficha de personaje',
      scope: 'item',
      required: false,
      defaultEnabled: true,
      fields: ['attributes'],
      settingsSchema: {
        showTypes: { type: 'boolean', default: true },
      },
    },
    {
      key: 'relation-list',
      name: 'Relaciones y referencias inversas',
      scope: 'item',
      required: false,
      defaultEnabled: true,
      fields: ['relations'],
      settingsSchema: {
        showIncoming: { type: 'boolean', default: true },
      },
    },
  ],
  defaultDesign: {
    schemaVersion: 1,
    components: [
      { type: 'title', enabled: true, order: 1, settings: {} },
      { type: 'body', enabled: true, order: 2, settings: {} },
      {
        type: 'character-sheet',
        enabled: true,
        order: 3,
        settings: { showTypes: true },
      },
      {
        type: 'relation-list',
        enabled: true,
        order: 4,
        settings: { showIncoming: true },
      },
    ],
  },
};

const COLLECTION: CollectionDesign = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Personajes',
  template_key: 'wiki',
  theme_key: 'plain',
  layout_key: 'wiki-default',
  config: {},
  config_revision: 1,
};

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('designerModel', () => {
  it('reorders items by keyboard and keeps sequential order values', () => {
    const items = effectiveConfig(COLLECTION, TEMPLATE).components;
    const moved = moveDesignItem(items, 2, -1);
    expect(moved.map((item) => item.type)).toEqual([
      'title',
      'character-sheet',
      'body',
      'relation-list',
    ]);
    expect(moved.map((item) => item.order)).toEqual([1, 2, 3, 4]);
    expect(moveDesignItem(items, 0, -1)).toBe(items);
    expect(moveDesignItem(items, 3, 1)).toBe(items);
  });

  it('validates components, settings and required entries', () => {
    const schema = designConfigSchema(TEMPLATE);
    expect(schema.safeParse(TEMPLATE.defaultDesign).success).toBe(true);

    const invalid = structuredClone(TEMPLATE.defaultDesign);
    invalid.components[2]!.settings['desconocido'] = 1;
    expect(schema.safeParse(invalid).success).toBe(false);

    const disabledRequired = structuredClone(TEMPLATE.defaultDesign);
    disabledRequired.components[0]!.enabled = false;
    expect(schema.safeParse(disabledRequired).success).toBe(false);

    const duplicateOrder = structuredClone(TEMPLATE.defaultDesign);
    duplicateOrder.components[3]!.order = 2;
    expect(schema.safeParse(duplicateOrder).success).toBe(false);
  });
});

describe('CollectionDesigner', () => {
  it('previews changes, reorders with the keyboard, restores defaults and publishes', async () => {
    const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/api/v1/auth/csrf/') return jsonResponse({ csrf_token: 'csrf-test' });
      if (path.endsWith('/design/') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          config_revision: number;
          theme_key: string;
          layout_key: string;
          config: { components: Array<{ type: string; enabled: boolean }> };
        };
        expect(body.config_revision).toBe(1);
        expect(body.theme_key).toBe('plain');
        expect(body.layout_key).toBe('wiki-default');
        expect(body.config.components.find((item) => item.type === 'relation-list')?.enabled).toBe(
          false,
        );
        return jsonResponse({
          ...COLLECTION,
          config: body.config,
          config_revision: 2,
        });
      }
      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const onPublished = vi.fn();

    render(
      <CollectionDesigner
        collection={COLLECTION}
        template={TEMPLATE}
        canEdit
        onPublished={onPublished}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Vista previa' })).toBeInTheDocument();
    expect(screen.getByText('Relaciones: Aliado — No disponible')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar Relaciones y referencias inversas' }));
    expect(screen.queryByText('Relaciones: Aliado — No disponible')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/design/'),
      expect.objectContaining({ method: 'PUT' }),
    );

    fireEvent.keyDown(screen.getByRole('listitem', { name: 'Componente Ficha de personaje' }), {
      key: 'ArrowUp',
    });
    expect(screen.getByText(/posición 2/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restaurar valores por defecto' }));
    expect(screen.getByText('Relaciones: Aliado — No disponible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar Relaciones y referencias inversas' }));
    expect(screen.queryByRole('combobox', { name: 'Tema' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Layout' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Publicar diseño' }));
    expect(await screen.findByText('Diseño publicado.')).toBeInTheDocument();
    expect(onPublished).toHaveBeenCalledWith(expect.objectContaining({ config_revision: 2 }));
  });

  it('offers to reload when the design revision conflicts', async () => {
    const fetchMock = vi.fn().mockImplementation(async (path: string) => {
      if (path === '/api/v1/auth/csrf/') return jsonResponse({ csrf_token: 'csrf-test' });
      if (path.endsWith('/design/')) return jsonResponse({ error: { message: 'La revisión de diseño cambió; vuelve a cargar la colección.' } }, 409);
      if (path.endsWith(`/collections/${COLLECTION.id}/`)) {
        return jsonResponse({ ...COLLECTION, config_revision: 3 });
      }
      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <CollectionDesigner
        collection={COLLECTION}
        template={TEMPLATE}
        canEdit
        onPublished={() => undefined}
        onClose={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Publicar diseño' }));
    expect(
      await screen.findByText('La revisión cambió; vuelve a cargar la colección.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recargar diseño publicado' }));
    expect(await screen.findByText('Diseño recargado.')).toBeInTheDocument();
    expect(screen.getByText(/revisión 3/)).toBeInTheDocument();
  });
});

describe('WikiFields', () => {
  it('shows typed attributes and hides unavailable relation titles and ids', async () => {
    const secretTitle = 'Ficha Secreta Oculta';
    const secretId = '00000000-0000-4000-8000-000000000099';
    const fetchMock = vi.fn().mockImplementation(async (path: string) => {
      if (path.endsWith('/relations/')) {
        return jsonResponse({
          outgoing: [
            {
              id: 'r1',
              type: 'aliado',
              available: false,
              title: null,
              label: 'No disponible',
            },
          ],
          incoming: [
            {
              id: 'r2',
              type: 'mentor',
              available: false,
              title: null,
              label: 'No disponible',
            },
          ],
        });
      }
      if (path.includes('/documents/?')) {
        return jsonResponse({ results: [] });
      }
      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const ydoc = new Y.Doc();
    const attribute = new Y.Map<unknown>();
    attribute.set('key', 'Nivel');
    attribute.set('type', 'number');
    attribute.set('value', 12);
    ydoc.getMap('attributes').set('a1', attribute);
    const relation = new Y.Map<unknown>();
    relation.set('type', 'aliado');
    relation.set('targetId', secretId);
    ydoc.getMap('relations').set('r1', relation);

    render(
      <WikiFields
        ydoc={ydoc}
        readOnly
        documentId="00000000-0000-4000-8000-000000000001"
        collectionId="00000000-0000-4000-8000-000000000002"
        workspaceId="00000000-0000-4000-8000-000000000003"
        relationsRevision={0}
      />,
    );

    expect(screen.getByDisplayValue('Nivel')).toBeInTheDocument();
    expect(screen.getByDisplayValue('12')).toBeInTheDocument();
    expect(await screen.findAllByLabelText('Relación no disponible')).toHaveLength(2);
    expect(screen.queryByText(secretTitle)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(secretId);
    expect(document.body.textContent).not.toContain(secretTitle);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    ydoc.destroy();
  });
});
