import { useMemo, useState } from 'react';
import { TEMPLATE_CARDS, TEMPLATE_CATEGORIES, loadRecentTemplates } from '../lib/templateCatalog';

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
  emptyLabel = 'No hay plantillas para esa búsqueda.',
}: TemplateGalleryProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [showAll, setShowAll] = useState(false);
  const recentKeys = useMemo(() => loadRecentTemplates(), []);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return TEMPLATE_CARDS.filter((card) => {
      const matchesCategory = !category || card.category === category;
      const matchesTerm =
        !term ||
        `${card.name} ${card.description} ${card.category}`.toLowerCase().includes(term);
      return matchesCategory && matchesTerm;
    });
  }, [query, category]);

  const hasFilters = Boolean(query.trim() || category);
  const visible = hasFilters || showAll ? filtered : filtered.slice(0, initialVisible);
  const recentCards = !hasFilters
    ? recentKeys
        .map((key) => TEMPLATE_CARDS.find((card) => card.key === key))
        .filter((card): card is (typeof TEMPLATE_CARDS)[number] => Boolean(card))
        .slice(0, 4)
    : [];

  const renderCard = (card: (typeof TEMPLATE_CARDS)[number]) => (
    <button
      key={card.key}
      type="button"
      onClick={() => onSelect(card.key)}
      className="group rounded-2xl border border-slate-800 bg-slate-950/50 p-4 text-left transition hover:border-[#6f8f77] hover:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-slate-800 text-xl" aria-hidden="true">{card.icon}</span>
        <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">{card.category}</span>
      </div>
      <h3 className="mt-3 font-semibold text-slate-100">{card.name}</h3>
      <p className="mt-1 text-sm leading-6 text-slate-400">{card.description}</p>
      <span className="mt-3 inline-block text-xs text-[#b7cbbd]">Usar plantilla →</span>
    </button>
  );

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="search"
          aria-label="Buscar plantilla"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar plantilla…"
          className="input-base w-full py-2 text-sm sm:max-w-xs"
        />
        <select
          aria-label="Filtrar plantillas por categoría"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="">Todas las categorías</option>
          {TEMPLATE_CATEGORIES.map((item) => (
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

      {recentCards.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-200">{recentTitle}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recentCards.map(renderCard)}
          </div>
        </div>
      ) : null}

      <div className={recentCards.length > 0 ? 'mt-6' : 'mt-5'}>
        {recentCards.length > 0 && !hasFilters ? (
          <h3 className="mb-3 text-sm font-semibold text-slate-200">
            {showAll ? 'Todas las plantillas' : 'Más plantillas'}
          </h3>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map(renderCard)}
        </div>
        {filtered.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">{emptyLabel}</p>
        ) : null}
      </div>

      {!hasFilters && filtered.length > initialVisible ? (
        <div className="mt-4">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Ver menos plantillas' : `Ver todas las plantillas (${filtered.length})`}
          </button>
        </div>
      ) : null}
    </div>
  );
}
