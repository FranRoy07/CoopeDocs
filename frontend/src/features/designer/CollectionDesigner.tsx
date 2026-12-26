import { useState, type KeyboardEvent } from 'react';
import { apiRequest } from '../../lib/api';
import {
  designConfigSchema,
  effectiveConfig,
  moveDesignItem,
  parseSettingInput,
  type CollectionDesign,
  type ComponentSpec,
  type DesignConfig,
  type SettingRule,
  type TemplateSpec,
} from './designerModel';

const PREVIEW_SAMPLES: Record<string, string> = {
  title: 'Título de ejemplo',
  body: 'Párrafo de texto enriquecido de ejemplo.',
  cover: 'Imagen de portada (solo lectura para quien tenga permiso).',
  servings: 'Porciones: 4',
  prepMinutes: 'Preparación: 20 min',
  cookMinutes: 'Cocción: 25 min',
  categories: 'Categorías: fantasy, juegos',
  ingredients: '4 huevos · sal al gusto',
  steps: '1. Mezclar · 2. Cocinar',
  'recipe-gallery': 'Galería de recetas de la colección',
  'category-filter': 'Filtro por categoría de la colección',
  'character-sheet': 'Nivel: 12 · Clase: Guardián',
  'relation-list': 'Relaciones: Aliado — No disponible',
  'article-index': 'Índice de artículos ordenado por título',
};

function settingsInputs(
  spec: ComponentSpec,
  settings: Record<string, unknown>,
  disabled: boolean,
  onChange: (key: string, value: unknown) => void,
) {
  return Object.entries(spec.settingsSchema).map(([key, rule]: [string, SettingRule]) => {
    const inputId = `setting-${spec.key}-${key}`;
    const label = key.replace(/([A-Z])/g, ' $1').toLowerCase();
    if (rule.type === 'boolean') {
      return (
        <label key={key} htmlFor={inputId} className="flex items-center gap-2 text-sm text-slate-400">
          <input
            id={inputId}
            type="checkbox"
            checked={Boolean(settings[key] ?? rule.default ?? false)}
            disabled={disabled}
            onChange={(event) => onChange(key, event.target.checked)}
          />
          {label}
        </label>
      );
    }
    if (rule.type === 'enum') {
      return (
        <label key={key} htmlFor={inputId} className="text-sm text-slate-400">
          {label}
          <select
            id={inputId}
            value={String(settings[key] ?? rule.default ?? rule.values[0] ?? '')}
            disabled={disabled}
            onChange={(event) => onChange(key, event.target.value)}
            className="ml-2 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
          >
            {rule.values.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      );
    }
    return (
      <label key={key} htmlFor={inputId} className="text-sm text-slate-400">
        {label}
        <input
          id={inputId}
          type={rule.type === 'integer' ? 'number' : 'text'}
          min={rule.type === 'integer' ? rule.min : undefined}
          max={rule.type === 'integer' ? rule.max : undefined}
          value={String(settings[key] ?? rule.default ?? '')}
          disabled={disabled}
          onChange={(event) => onChange(key, parseSettingInput(rule, event.target.value))}
          className="ml-2 w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
        />
      </label>
    );
  });
}

export default function CollectionDesigner({
  collection,
  template,
  canEdit,
  onPublished,
  onClose,
}: {
  collection: CollectionDesign;
  template: TemplateSpec;
  canEdit: boolean;
  onPublished: (updated: CollectionDesign) => void;
  onClose: () => void;
}) {
  const initialConfig = effectiveConfig(collection, template);
  const [config, setConfig] = useState<DesignConfig>(initialConfig);
  const [themeKey, setThemeKey] = useState(collection.theme_key || template.defaultTheme);
  const [layoutKey, setLayoutKey] = useState(collection.layout_key || template.defaultLayout);
  const [revision, setRevision] = useState(collection.config_revision);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [needsReload, setNeedsReload] = useState(false);

  const specs = new Map(template.componentSpecs.map((spec) => [spec.key, spec]));
  const editable = canEdit;
  const orderedComponents = [...config.components].sort((a, b) => a.order - b.order);
  const enabledComponents = orderedComponents.filter((item) => item.enabled);

  const toggleComponent = (type: string) => {
    if (!editable) return;
    const spec = specs.get(type);
    if (spec?.required) return;
    setConfig((current) => ({
      ...current,
      components: current.components.map((item) =>
        item.type === type ? { ...item, enabled: !item.enabled } : item,
      ),
    }));
    setDirty(true);
  };

  const moveComponent = (index: number, delta: number) => {
    if (!editable) return;
    setConfig((current) => {
      const sorted = [...current.components].sort((a, b) => a.order - b.order);
      return { ...current, components: moveDesignItem(sorted, index, delta) };
    });
    setDirty(true);
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLLIElement>, index: number) => {
    if (!editable) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveComponent(index, -1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveComponent(index, 1);
    }
  };

  const updateSetting = (type: string, key: string, value: unknown) => {
    if (!editable) return;
    setConfig((current) => ({
      ...current,
      components: current.components.map((item) =>
        item.type === type ? { ...item, settings: { ...item.settings, [key]: value } } : item,
      ),
    }));
    setDirty(true);
  };

  const restoreDefaults = () => {
    if (!editable) return;
    setConfig(structuredClone(template.defaultDesign));
    setThemeKey(template.defaultTheme);
    setLayoutKey(template.defaultLayout);
    setDirty(true);
    setNeedsReload(false);
    setMessage('Valores por defecto en la vista previa; publica para aplicarlos.');
  };

  const reloadCollection = async () => {
    try {
      const updated = await apiRequest<CollectionDesign>(
        `/api/v1/collections/${collection.id}/`,
      );
      setConfig(effectiveConfig(updated, template));
      setThemeKey(updated.theme_key);
      setLayoutKey(updated.layout_key);
      setRevision(updated.config_revision);
      setDirty(false);
      setNeedsReload(false);
      setMessage('Diseño recargado.');
      onPublished(updated);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo recargar el diseño.');
    }
  };

  const publish = async () => {
    const validation = designConfigSchema(template).safeParse(config);
    if (!validation.success) {
      setMessage(validation.error.issues[0]?.message ?? 'Configuración inválida.');
      return;
    }
    try {
      const updated = await apiRequest<CollectionDesign>(
        `/api/v1/collections/${collection.id}/design/`,
        {
          method: 'PUT',
          body: JSON.stringify({
            theme_key: themeKey,
            layout_key: layoutKey,
            config: validation.data,
            config_revision: revision,
          }),
        },
      );
      setConfig(effectiveConfig(updated, template));
      setThemeKey(updated.theme_key);
      setLayoutKey(updated.layout_key);
      setRevision(updated.config_revision);
      setDirty(false);
      setNeedsReload(false);
      setMessage('Diseño publicado.');
      onPublished(updated);
    } catch (error) {
      if (error instanceof Error && error.message.includes('revisión')) {
        setNeedsReload(true);
      }
      setMessage(error instanceof Error ? error.message : 'No se pudo publicar el diseño.');
    }
  };

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-6 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button type="button" onClick={onClose} className="text-sm text-slate-400">
            Volver
          </button>
          <div>
            <h1 className="text-2xl font-semibold">Diseñador: {collection.name}</h1>
            <p className="text-sm text-slate-400">
              Plantilla {template.name} · revisión {revision}
              {dirty ? ' · vista previa sin publicar' : ' · publicado'}
            </p>
          </div>
        </div>
        {editable ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={restoreDefaults}
              className="rounded-lg border border-slate-700 px-3 py-2 text-sm"
            >
              Restaurar valores por defecto
            </button>
            <button
              type="button"
              onClick={() => void publish()}
              className="rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-slate-950"
            >
              Publicar diseño
            </button>
          </div>
        ) : null}
      </header>

      {!editable ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">
          Solo el propietario del workspace puede publicar cambios de diseño.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold">Componentes</h2>
          <p className="mt-1 text-xs text-slate-400">
            Usa los botones o las flechas ↑/↓ con el foco en un componente para reordenar,
            sin arrastrar.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-slate-400">
              Tema
              <select
                aria-label="Tema"
                value={themeKey}
                disabled={!editable}
                onChange={(event) => {
                  setThemeKey(event.target.value);
                  setDirty(true);
                }}
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              >
                {template.themes.map((theme) => (
                  <option key={theme} value={theme}>
                    {theme}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-slate-400">
              Layout
              <select
                aria-label="Layout"
                value={layoutKey}
                disabled={!editable}
                onChange={(event) => {
                  setLayoutKey(event.target.value);
                  setDirty(true);
                }}
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              >
                {template.layouts.map((layout) => (
                  <option key={layout} value={layout}>
                    {layout}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <ol className="mt-5 space-y-3">
            {orderedComponents.map((item, index) => {
              const spec = specs.get(item.type);
              if (!spec) return null;
              return (
                <li
                  key={item.type}
                  tabIndex={0}
                  onKeyDown={(event) => handleRowKeyDown(event, index)}
                  aria-label={`Componente ${spec.name}`}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-100">{spec.name}</p>
                      <p className="text-xs text-slate-400">
                        {spec.scope === 'collection' ? 'Colección' : 'Ítem'}
                        {spec.required ? ' · obligatorio' : ''} · posición {index + 1}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={item.enabled}
                        aria-label={`${item.enabled ? 'Desactivar' : 'Activar'} ${spec.name}`}
                        disabled={!editable || spec.required}
                        onClick={() => toggleComponent(item.type)}
                        className="rounded border border-slate-700 px-2 py-1 text-xs"
                      >
                        {item.enabled ? 'Activado' : 'Desactivado'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Subir ${spec.name}`}
                        disabled={!editable || index === 0}
                        onClick={() => moveComponent(index, -1)}
                        className="rounded border border-slate-700 px-2 py-1 text-xs"
                      >
                        Subir
                      </button>
                      <button
                        type="button"
                        aria-label={`Bajar ${spec.name}`}
                        disabled={!editable || index === orderedComponents.length - 1}
                        onClick={() => moveComponent(index, 1)}
                        className="rounded border border-slate-700 px-2 py-1 text-xs"
                      >
                        Bajar
                      </button>
                    </div>
                  </div>
                  {Object.keys(spec.settingsSchema).length > 0 ? (
                    <fieldset className="mt-3 flex flex-wrap gap-4 border-t border-slate-800 pt-3">
                      <legend className="sr-only">Ajustes de {spec.name}</legend>
                      {settingsInputs(spec, item.settings, !editable, (key, value) =>
                        updateSetting(item.type, key, value),
                      )}
                    </fieldset>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>

        <section
          aria-label="Vista previa del diseño"
          className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Vista previa</h2>
            <span className="text-xs text-slate-400">
              {themeKey} · {layoutKey}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Muestra el borrador antes de publicar. Desactivar un componente oculta sus datos sin
            borrarlos.
          </p>
          <div className="mt-5 space-y-3">
            {enabledComponents.map((item) => (
              <div
                key={item.type}
                className="rounded-xl border border-slate-800 bg-slate-950/40 p-4"
              >
                <p className="text-xs uppercase tracking-wide text-emerald-300">
                  {specs.get(item.type)?.name ?? item.type}
                </p>
                <p className="mt-1 text-sm text-slate-200">
                  {PREVIEW_SAMPLES[item.type] ?? 'Componente habilitado'}
                </p>
              </div>
            ))}
          </div>
          {message ? <p role="status" className="mt-4 text-sm text-slate-300">{message}</p> : null}
          {needsReload ? (
            <button
              type="button"
              onClick={() => void reloadCollection()}
              className="mt-3 rounded-lg border border-sky-400/40 px-3 py-2 text-sm text-sky-200"
            >
              Recargar diseño publicado
            </button>
          ) : null}
        </section>
      </div>
    </main>
  );
}
