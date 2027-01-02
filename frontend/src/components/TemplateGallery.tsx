import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadCustomTemplateCards, removeCustomTemplate } from '../lib/customTemplates';
import { useI18n } from '../lib/i18n';
import {
  TEMPLATE_CARDS,
  TEMPLATE_CATEGORIES,
  loadFavoriteTemplates,
  loadRecentTemplates,
  toggleFavoriteTemplate,
  type TemplateCard,
} from '../lib/templateCatalog';

interface TemplateGalleryProps {
  onSelect: (templateKey: string) => void;
  initialVisible?: number;
  recentTitle?: string;
  emptyLabel?: string;
}

export default function TemplateGallery({
  onSelect,
  initialVisible = 6,
  recentTitle = 'Usadas recientemente',
  emptyLabel = '',
}: TemplateGalleryProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState<TemplateCard | null>(null);
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>(() => loadFavoriteTemplates());
  const [customCards, setCustomCards] = useState<TemplateCard[]>(() => loadCustomTemplateCards());
  const allCards = useMemo(() => [...customCards, ...TEMPLATE_CARDS], [customCards]);
  const recentKeys = useMemo(() => loadRecentTemplates(), []);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return allCards.filter((card) => {
      const matchesCategory = !category || card.category === category;
      const matchesTerm =
        !term ||
        `${card.name} ${card.description} ${card.category}`.toLowerCase().includes(term);
      return matchesCategory && matchesTerm;
    });
  }, [query, category, allCards]);

  const hasFilters = Boolean(query.trim() || category);
  const visible = hasFilters || showAll ? filtered : filtered.slice(0, initialVisible);
  const recentCards = !hasFilters
    ? recentKeys
        .map((key) => allCards.find((card) => card.key === key))
        .filter((card): card is TemplateCard => Boolean(card))
        .slice(0, 4)
    : [];
  const favoriteCards = !hasFilters
    ? favoriteKeys
        .map((key) => allCards.find((card) => card.key === key))
        .filter((card): card is TemplateCard => Boolean(card))
        .slice(0, 4)
    : [];

  const toggleFavorite = (key: string) => {
    setFavoriteKeys(toggleFavoriteTemplate(key));
  };

  const renderCard = (card: TemplateCard) => {
    const isFavorite = favoriteKeys.includes(card.key);
    return (
      <article
        key={card.key}
        className="group flex flex-col rounded-2xl border border-slate-800 bg-slate-950/50 p-4 transition hover:border-[#6f8f77] hover:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-slate-800 text-xl" aria-hidden="true">{card.icon}</span>
          <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400">{card.category}</span>
        </div>
        <h3 className="mt-3 font-semibold text-slate-100">{card.name}</h3>
        <p className="mt-1 flex-1 text-sm leading-6 text-slate-400">{card.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelect(card.key)}
            className="text-xs font-medium text-[#b7cbbd] hover:underline"
          >
            {t('templates.use', { name: card.name })}
          </button>
          <button
            type="button"
            onClick={() => setPreview(card)}
            className="btn-ghost btn-xs"
            aria-label={t('templates.previewAria', { name: card.name })}
          >
            {t('templates.preview')}
          </button>
          <button
            type="button"
            onClick={() => toggleFavorite(card.key)}
            aria-pressed={isFavorite}
            aria-label={t(isFavorite ? 'templates.favoriteRemove' : 'templates.favoriteAdd', { name: card.name })}
            className="btn-ghost btn-xs ml-auto"
            title="Plantilla favorita"
          >
            {isFavorite ? '★' : '☆'}
          </button>
          {card.isCustom ? (
            <button
              type="button"
              className="btn-ghost btn-xs text-rose-300"
              aria-label={`Eliminar plantilla ${card.name}`}
              onClick={() => {
                removeCustomTemplate(card.key);
                setCustomCards(loadCustomTemplateCards());
              }}
            >
              Eliminar
            </button>
          ) : null}
        </div>
      </article>
    );
  };

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="search"
          aria-label={t('templates.searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('templates.searchPlaceholder')}
          className="input-base w-full py-2 text-sm sm:max-w-xs"
        />
        <select
          aria-label={t('templates.filterLabel')}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="">{t('templates.allCategories')}</option>
          {Array.from(new Set([...TEMPLATE_CATEGORIES, ...customCards.map((card) => card.category)])).map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        {hasFilters ? (
          <button
            type="button"
            className="btn-ghost btn-sm self-start sm:self-auto"
            onClick={() => { setQuery(''); setCategory(''); }}
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      {customCards.length > 0 && !hasFilters ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-200">Mis plantillas</h3>
          <p className="mt-1 text-xs text-slate-400">Plantillas guardadas desde tus documentos en este navegador.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {customCards.map(renderCard)}
          </div>
        </div>
      ) : null}

      {favoriteCards.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-200">Plantillas favoritas</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {favoriteCards.map(renderCard)}
          </div>
        </div>
      ) : null}

      {recentCards.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-200">{recentTitle}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recentCards.map(renderCard)}
          </div>
        </div>
      ) : null}

      <div className={recentCards.length > 0 || favoriteCards.length > 0 ? 'mt-6' : 'mt-5'}>
        {!hasFilters && (recentCards.length > 0 || favoriteCards.length > 0) ? (
          <h3 className="mb-3 text-sm font-semibold text-slate-200">
            {showAll ? 'Todas las plantillas' : 'Más plantillas'}
          </h3>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map(renderCard)}
        </div>
        {filtered.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">{emptyLabel || t('templates.empty')}</p>
        ) : null}
      </div>

      {!hasFilters && filtered.length > initialVisible ? (
        <div className="mt-4">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? t('templates.showLess') : t('templates.showAll', { count: filtered.length })}
          </button>
        </div>
      ) : null}

      {preview
        ? createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-3 sm:p-4"
              role="presentation"
              onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(null); }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="template-preview-title"
                className="flex max-h-[min(88dvh,48rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
              >
                <div className="flex flex-none items-start justify-between gap-3 border-b border-slate-800 p-4 sm:p-5 sm:pb-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#b7cbbd]">{preview.category}</p>
                    <h2 id="template-preview-title" className="mt-1 text-lg font-semibold sm:text-xl">{preview.icon} {preview.name}</h2>
                  </div>
                  <button type="button" className="btn-ghost btn-xs shrink-0" onClick={() => setPreview(null)} aria-label="Cerrar vista previa">Cerrar</button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
                  <p className="text-sm text-slate-300">{preview.description}</p>
                  <p className="mt-3 text-xs text-slate-400">Título sugerido: {preview.sampleTitle}</p>
                  {preview.fields.length > 0 ? (
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold text-slate-200">Datos que incluye</h3>
                      <ul className="mt-2 grid gap-1 text-sm text-slate-300 sm:grid-cols-2">
                        {preview.fields.map((field) => (
                          <li key={field.key} className="min-w-0 break-words">• {field.label}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-slate-400">Documento de texto libre, sin campos adicionales.</p>
                  )}
                </div>
                <div className="flex flex-none flex-wrap justify-end gap-2 border-t border-slate-800 p-4 sm:p-5 sm:pt-3">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setPreview(null)}>Cancelar</button>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => { const key = preview.key; setPreview(null); onSelect(key); }}
                  >
                    Usar esta plantilla
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
