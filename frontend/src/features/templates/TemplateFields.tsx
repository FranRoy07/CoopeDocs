import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
import { getTemplateFields, type TemplateFieldSpec } from '../../lib/templateCatalog';

interface TemplateFieldsProps {
  ydoc: Y.Doc;
  templateKey: string;
  readOnly?: boolean;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function defaultValue(field: TemplateFieldSpec): unknown {
  switch (field.type) {
    case 'number':
      return field.min ?? 0;
    case 'boolean':
      return false;
    case 'select':
      return field.options?.[0] ?? '';
    case 'tags':
    case 'checklist':
    case 'table':
      return [];
    default:
      return '';
  }
}

function normalizeChecklist(value: unknown): Array<{ id: string; text: string; done: boolean }> {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    if (isRecord(item)) {
      return {
        id: typeof item.id === 'string' ? item.id : `item-${index}`,
        text: typeof item.text === 'string' ? item.text : String(item.label ?? ''),
        done: Boolean(item.done),
      };
    }
    return { id: `item-${index}`, text: String(item ?? ''), done: false };
  });
}

function TagsInput({
  value,
  readOnly,
  onChange,
  label,
}: {
  value: string[];
  readOnly?: boolean;
  onChange: (next: string[]) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(value.join(', '));

  const commit = () => {
    onChange(draft.split(',').map((item) => item.trim()).filter(Boolean));
  };

  return (
    <input
      aria-label={label}
      value={draft}
      disabled={readOnly}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commit(); } }}
      placeholder="Separados por coma"
      className="input-base mt-1 py-2 text-sm"
    />
  );
}

function FieldControl({
  field,
  value,
  readOnly,
  onChange,
}: {
  field: TemplateFieldSpec;
  value: unknown;
  readOnly?: boolean;
  onChange: (next: unknown) => void;
}) {
  const label = field.label;
  const effective = value === undefined || value === null ? defaultValue(field) : value;

  if (field.type === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input
          type="checkbox"
          checked={Boolean(effective)}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    );
  }

  if (field.type === 'checklist') {
    const items = normalizeChecklist(effective);
    const update = (next: Array<{ id: string; text: string; done: boolean }>) => onChange(next);
    return (
      <div className="sm:col-span-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-300">{label}</span>
          {!readOnly ? (
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => update([...items, { id: crypto.randomUUID(), text: '', done: false }])}
            >
              Agregar
            </button>
          ) : null}
        </div>
        <div className="space-y-2">
          {items.map((item, index) => (
            <div key={item.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label={`${label} ${item.text || index + 1} completado`}
                checked={item.done}
                disabled={readOnly}
                onChange={(event) => update(items.map((current) => current.id === item.id ? { ...current, done: event.target.checked } : current))}
              />
              <input
                aria-label={`${label} elemento ${index + 1}`}
                value={item.text}
                disabled={readOnly}
                onChange={(event) => update(items.map((current) => current.id === item.id ? { ...current, text: event.target.value } : current))}
                className="input-base min-w-0 flex-1 py-1.5 text-sm"
                placeholder="Elemento"
              />
              {!readOnly ? (
                <button
                  type="button"
                  aria-label={`Quitar ${label} elemento ${index + 1}`}
                  className="text-xs text-rose-300"
                  onClick={() => update(items.filter((current) => current.id !== item.id))}
                >
                  Quitar
                </button>
              ) : null}
            </div>
          ))}
          {items.length === 0 ? <p className="text-xs text-slate-400">Sin elementos todavía.</p> : null}
        </div>
      </div>
    );
  }

  if (field.type === 'table') {
    const initialColumns = field.columns ?? [];
    const rawRows = Array.isArray(effective) ? effective.filter(isRecord) : [];
    const columns = initialColumns.length > 0
      ? initialColumns
      : Object.keys(rawRows[0] ?? {}).map((key) => ({ key, label: key }));
    const rows = rawRows.map((row) => Object.fromEntries(columns.map((column) => [column.key, String(row[column.key] ?? '')])));
    const update = (next: JsonRecord[]) => onChange(next);
    return (
      <div className="sm:col-span-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-300">{label}</span>
          {!readOnly ? (
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => update([...rows, Object.fromEntries(columns.map((column) => [column.key, '']))])}
            >
              Agregar fila
            </button>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key} className="border border-slate-800 px-2 py-1 text-left text-xs font-medium text-slate-400">
                    {column.label}
                  </th>
                ))}
                {!readOnly ? <th className="w-16 border border-slate-800" aria-label="Acciones" /> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {columns.map((column) => (
                    <td key={column.key} className="border border-slate-800 p-1">
                      <input
                        aria-label={`${label} fila ${rowIndex + 1} ${column.label}`}
                        value={String(row[column.key] ?? '')}
                        disabled={readOnly}
                        onChange={(event) => update(rows.map((current, index) => index === rowIndex ? { ...current, [column.key]: event.target.value } : current))}
                        className="w-full rounded bg-transparent px-2 py-1.5 text-sm text-slate-100 outline-none focus:bg-slate-950"
                      />
                    </td>
                  ))}
                  {!readOnly ? (
                    <td className="border border-slate-800 p-1 text-center">
                      <button
                        type="button"
                        aria-label={`Quitar ${label} fila ${rowIndex + 1}`}
                        className="text-xs text-rose-300"
                        onClick={() => update(rows.filter((_, index) => index !== rowIndex))}
                      >
                        ✕
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? <p className="mt-2 text-xs text-slate-400">Sin filas todavía.</p> : null}
      </div>
    );
  }

  if (field.type === 'tags') {
    const list = Array.isArray(effective) ? effective.map(String) : [];
    return (
      <label className="block text-sm text-slate-300">
        {label}
        <TagsInput label={label} value={list} readOnly={readOnly} onChange={onChange} />
      </label>
    );
  }

  if (field.type === 'select') {
    return (
      <label className="block text-sm text-slate-300">
        {label}
        <select
          aria-label={label}
          value={String(effective)}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
          className="input-base mt-1 py-2 text-sm"
        >
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'textarea') {
    return (
      <label className="block text-sm text-slate-300 sm:col-span-2">
        {label}
        <textarea
          aria-label={label}
          value={String(effective)}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
          placeholder={field.placeholder}
          rows={3}
          className="input-base mt-1 py-2 text-sm"
        />
      </label>
    );
  }

  return (
    <label className="block text-sm text-slate-300">
      {label}
      <input
        aria-label={label}
        type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
        min={field.min}
        max={field.max}
        value={field.type === 'number' ? String(Number(effective) || 0) : String(effective)}
        disabled={readOnly}
        onChange={(event) => {
          if (field.type === 'number') {
            const next = Number(event.target.value);
            onChange(Number.isFinite(next) ? next : 0);
          } else {
            onChange(event.target.value);
          }
        }}
        placeholder={field.placeholder}
        className="input-base mt-1 py-2 text-sm"
      />
    </label>
  );
}

export default function TemplateFields({ ydoc, templateKey, readOnly = false }: TemplateFieldsProps) {
  const fieldsMap = useMemo(() => ydoc.getMap<unknown>('fields'), [ydoc]);
  const schema = useMemo(() => getTemplateFields(templateKey), [templateKey]);
  const [values, setValues] = useState<Record<string, unknown>>(() => fieldsMap.toJSON());

  useEffect(() => {
    const observe = () => setValues(fieldsMap.toJSON());
    fieldsMap.observe(observe);
    observe();
    return () => fieldsMap.unobserve(observe);
  }, [fieldsMap]);

  if (schema.length === 0) return null;

  const setField = (key: string, value: unknown) => {
    if (readOnly) return;
    ydoc.transact(() => {
      fieldsMap.set(key, value);
    });
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-950/40 p-5" aria-label="Datos de la plantilla">
      <h2 className="text-base font-semibold">Datos de la plantilla</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {schema.map((field) => (
          <FieldControl
            key={field.key}
            field={field}
            value={values[field.key]}
            readOnly={readOnly}
            onChange={(next) => setField(field.key, next)}
          />
        ))}
      </div>
    </section>
  );
}
