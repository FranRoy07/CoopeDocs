import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { apiRequest } from '../../lib/api';

const ATTRIBUTE_TYPES = ['text', 'number', 'boolean', 'date'] as const;
type AttributeType = (typeof ATTRIBUTE_TYPES)[number];

interface AttributeRow {
  id: string;
  key: string;
  type: AttributeType;
  value: string;
}

interface RelationRow {
  id: string;
  type: string;
  targetId: string;
}

interface ResolvedRelation {
  id: string;
  type: string;
  available: boolean;
  title: string | null;
  targetId?: string;
  label?: string;
}

interface RelationsResponse {
  outgoing: ResolvedRelation[];
  incoming: ResolvedRelation[];
}

interface TargetOption {
  id: string;
  title: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function emptyValue(type: AttributeType): string {
  if (type === 'number') return '0';
  if (type === 'boolean') return 'false';
  if (type === 'date') return new Date().toISOString().slice(0, 10);
  return '';
}

function typedValue(type: AttributeType, raw: string): unknown {
  if (type === 'number') {
    const number = Number(raw);
    return Number.isFinite(number) ? number : 0;
  }
  if (type === 'boolean') return raw === 'true';
  if (type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  return raw.slice(0, 500);
}

function displayValue(type: AttributeType, value: unknown): string {
  if (type === 'boolean') return value ? 'Sí' : 'No';
  return value === undefined || value === null ? '' : String(value);
}

export default function WikiFields({
  ydoc,
  readOnly,
  documentId,
  collectionId,
  workspaceId,
  relationsRevision = 0,
}: {
  ydoc: Y.Doc;
  readOnly: boolean;
  documentId?: string;
  collectionId?: string;
  workspaceId?: string;
  relationsRevision?: number;
}) {
  const canUseRelations = Boolean(documentId && collectionId && workspaceId);
  const attributesMap = ydoc.getMap<Y.Map<unknown>>('attributes');
  const relationsMap = ydoc.getMap<Y.Map<unknown>>('relations');
  const [attributes, setAttributes] = useState<AttributeRow[]>([]);
  const [relations, setRelations] = useState<RelationRow[]>([]);
  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [resolved, setResolved] = useState<RelationsResponse>({ outgoing: [], incoming: [] });
  const [newKey, setNewKey] = useState('');
  const [newType, setNewType] = useState<AttributeType>('text');
  const [newValue, setNewValue] = useState('');
  const [newRelationType, setNewRelationType] = useState('aliado');
  const [newTargetId, setNewTargetId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const observeAttributes = () => {
      setAttributes(
        Array.from(attributesMap.entries())
          .map(([id, item]): AttributeRow | null => {
            const type = item.get('type');
            if (typeof type !== 'string' || !ATTRIBUTE_TYPES.includes(type as AttributeType)) {
              return null;
            }
            return {
              id,
              key: String(item.get('key') ?? ''),
              type: type as AttributeType,
              value: displayValue(type as AttributeType, item.get('value')),
            };
          })
          .filter((item): item is AttributeRow => item !== null),
      );
    };
    const observeRelations = () => {
      setRelations(
        Array.from(relationsMap.entries()).map(([id, item]): RelationRow => ({
          id,
          type: String(item.get('type') ?? ''),
          targetId: String(item.get('targetId') ?? ''),
        })),
      );
    };
    attributesMap.observeDeep(observeAttributes);
    relationsMap.observeDeep(observeRelations);
    observeAttributes();
    observeRelations();
    return () => {
      attributesMap.unobserveDeep(observeAttributes);
      relationsMap.unobserveDeep(observeRelations);
    };
  }, [attributesMap, relationsMap]);

  const targetsEnabled = Boolean(canUseRelations && collectionId && workspaceId && documentId);

  useEffect(() => {
    if (!targetsEnabled || !collectionId || !workspaceId || !documentId) return;
    let active = true;
    const loadTargets = async () => {
      try {
        const response = await apiRequest<{ results: TargetOption[] }>(
          `/api/v1/documents/?workspace=${encodeURIComponent(workspaceId)}&collection=${encodeURIComponent(collectionId)}`,
        );
        if (active) setTargets(response.results.filter((item) => item.id !== documentId));
      } catch {
        if (active) setTargets([]);
      }
    };
    void loadTargets();
    return () => {
      active = false;
    };
  }, [targetsEnabled, collectionId, documentId, workspaceId]);

  const availableTargets = targetsEnabled ? targets : [];

  const loadResolved = async () => {
    if (!canUseRelations || !documentId) return;
    try {
      const response = await apiRequest<RelationsResponse>(
        `/api/v1/documents/${documentId}/relations/`,
      );
      setResolved(response);
      setMessage('');
    } catch {
      setMessage('No se pudieron cargar las relaciones.');
    }
  };

  useEffect(() => {
    if (!canUseRelations || !documentId) {
      return;
    }
    let active = true;
    const fetchRelations = async () => {
      try {
        const response = await apiRequest<RelationsResponse>(
          `/api/v1/documents/${documentId}/relations/`,
        );
        if (active) {
          setResolved(response);
          setMessage('');
        }
      } catch {
        if (active) setMessage('No se pudieron cargar las relaciones.');
      }
    };
    void fetchRelations();
    return () => {
      active = false;
    };
  }, [canUseRelations, documentId, relationsRevision]);

  const addAttribute = () => {
    if (readOnly || !newKey.trim()) return;
    const id = crypto.randomUUID();
    const item = new Y.Map<unknown>();
    item.set('key', newKey.trim().slice(0, 80));
    item.set('type', newType);
    item.set('value', typedValue(newType, newValue || emptyValue(newType)));
    ydoc.transact(() => attributesMap.set(id, item));
    setNewKey('');
    setNewValue('');
  };

  const updateAttribute = (id: string, patch: Partial<AttributeRow>) => {
    if (readOnly) return;
    const item = attributesMap.get(id);
    if (!item) return;
    ydoc.transact(() => {
      if (patch.key !== undefined) item.set('key', patch.key.slice(0, 80));
      if (patch.type !== undefined) {
        item.set('type', patch.type);
        item.set('value', typedValue(patch.type, emptyValue(patch.type)));
      }
      if (patch.value !== undefined) {
        item.set('value', typedValue(patch.type ?? (item.get('type') as AttributeType), patch.value));
      }
    });
  };

  const removeAttribute = (id: string) => {
    if (readOnly) return;
    ydoc.transact(() => attributesMap.delete(id));
  };

  const addRelation = () => {
    if (readOnly || !canUseRelations) return;
    const targetId = newTargetId.trim();
    if (!UUID_PATTERN.test(targetId)) {
      setMessage('Selecciona una ficha válida de la colección.');
      return;
    }
    const id = crypto.randomUUID();
    const item = new Y.Map<unknown>();
    item.set('type', newRelationType.trim().slice(0, 64) || 'relación');
    item.set('targetId', targetId.toLowerCase());
    ydoc.transact(() => relationsMap.set(id, item));
    setNewTargetId('');
    setMessage('Relación agregada; publicada tras la sincronización.');
  };

  const removeRelation = (id: string) => {
    if (readOnly || !canUseRelations) return;
    ydoc.transact(() => relationsMap.delete(id));
  };

  const renderRelation = (relation: ResolvedRelation, keyPrefix: string) => (
    <li key={`${keyPrefix}-${relation.id}`} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded bg-slate-800 px-2 py-1 text-xs text-[#b7cbbd]">
        {relation.type}
      </span>
      {relation.available ? (
        <span>{relation.title || 'Ficha sin título'}</span>
      ) : (
        <span className="text-slate-400" aria-label="Relación no disponible">
          {relation.label ?? 'No disponible'}
        </span>
      )}
    </li>
  );

  return (
    <section className="mt-6 grid min-w-0 gap-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/40 p-4 sm:p-5 xl:grid-cols-2">
      <div className="min-w-0">
        <h2 className="font-semibold">Atributos tipados</h2>
        <div className="mt-3 space-y-3">
          {attributes.map((attribute) => (
            <div
              key={attribute.id}
              className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)_auto]"
            >
              <input
                aria-label="Clave del atributo"
                value={attribute.key}
                disabled={readOnly}
                onChange={(event) => updateAttribute(attribute.id, { key: event.target.value })}
                className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
              />
              <select
                aria-label="Tipo de atributo"
                value={attribute.type}
                disabled={readOnly}
                onChange={(event) =>
                  updateAttribute(attribute.id, {
                    type: event.target.value as AttributeType,
                  })
                }
                className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
              >
                {ATTRIBUTE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {attribute.type === 'boolean' ? (
                <select
                  aria-label="Valor del atributo"
                  value={attribute.value}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateAttribute(attribute.id, { value: event.target.value })
                  }
                  className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
                >
                  <option value="false">No</option>
                  <option value="true">Sí</option>
                </select>
              ) : (
                <input
                  aria-label="Valor del atributo"
                  type={
                    attribute.type === 'number'
                      ? 'number'
                      : attribute.type === 'date'
                        ? 'date'
                        : 'text'
                  }
                  value={attribute.value}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateAttribute(attribute.id, { value: event.target.value })
                  }
                  className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
                />
              )}
              <button
                type="button"
                disabled={readOnly}
                onClick={() => removeAttribute(attribute.id)}
                className="text-sm text-rose-300"
              >
                Quitar
              </button>
            </div>
          ))}
        </div>
        {!readOnly ? (
          <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)_auto]">
            <input
              aria-label="Nueva clave de atributo"
              value={newKey}
              onChange={(event) => setNewKey(event.target.value)}
              placeholder="Ej. Nivel"
              className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
            />
            <select
              aria-label="Nuevo tipo de atributo"
              value={newType}
              onChange={(event) => {
                const type = event.target.value as AttributeType;
                setNewType(type);
                setNewValue(emptyValue(type));
              }}
              className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
            >
              {ATTRIBUTE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <input
              aria-label="Nuevo valor de atributo"
              type={newType === 'number' ? 'number' : newType === 'date' ? 'date' : 'text'}
              value={newValue}
              onChange={(event) => setNewValue(event.target.value)}
              className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
            />
            <button
              type="button"
              onClick={addAttribute}
              disabled={!newKey.trim()}
              className="btn-primary btn-sm disabled:opacity-45"
            >
              Agregar
            </button>
          </div>
        ) : null}
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Relaciones entre fichas</h2>
          {canUseRelations ? (
            <button
              type="button"
              onClick={() => void loadResolved()}
              className="text-xs text-[#b7cbbd]"
            >
              Actualizar relaciones
            </button>
          ) : null}
        </div>
        {!canUseRelations ? (
          <p className="mt-3 text-sm text-slate-400">
            Las relaciones entre fichas se guardan en la nube. Crea una cuenta para conectarlas entre documentos.
          </p>
        ) : (
          <>
            <datalist id="wiki-relation-targets">
              {availableTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.title || 'Sin título'}
                </option>
              ))}
            </datalist>
            <div className="mt-3 space-y-2">
              {relations.map((relation) => {
                const resolvedRelation = resolved.outgoing.find((item) => item.id === relation.id);
                const visibleTarget = resolvedRelation?.available
                  ? resolvedRelation.title || 'Ficha sin título'
                  : resolvedRelation?.label ?? 'No disponible';
                return (
                  <div key={relation.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {relation.type} · {visibleTarget}
                    </span>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => removeRelation(relation.id)}
                      className="text-xs text-rose-300"
                    >
                      Quitar
                    </button>
                  </div>
                );
              })}
            </div>
            {!readOnly ? (
              <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,110px)_minmax(0,1fr)_auto]">
                <input
                  aria-label="Tipo de relación"
                  value={newRelationType}
                  onChange={(event) => setNewRelationType(event.target.value)}
                  className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
                />
                <input
                  aria-label="Identificador de la ficha destino"
                  list="wiki-relation-targets"
                  value={newTargetId}
                  onChange={(event) => setNewTargetId(event.target.value)}
                  placeholder="ID de ficha de esta colección"
                  className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={addRelation}
                  className="btn-primary btn-sm"
                >
                  Relacionar
                </button>
              </div>
            ) : null}
            {message ? <p role="status" className="mt-3 text-sm text-slate-300">{message}</p> : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-300">Relaciones salientes</h3>
                <ul className="mt-2 space-y-2">
                  {resolved.outgoing.map((relation) =>
                    renderRelation(relation, 'outgoing'),
                  )}
                  {resolved.outgoing.length === 0 ? (
                    <li className="text-xs text-slate-400">Sin relaciones.</li>
                  ) : null}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-300">Referencias inversas</h3>
                <ul className="mt-2 space-y-2">
                  {resolved.incoming.map((relation) =>
                    renderRelation(relation, 'incoming'),
                  )}
                  {resolved.incoming.length === 0 ? (
                    <li className="text-xs text-slate-400">Sin referencias inversas.</li>
                  ) : null}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
