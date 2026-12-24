import { useEffect, useState } from 'react';
import * as Y from 'yjs';

interface Ingredient {
  id: string;
  order: string;
  amount: number;
  unit: string;
  name: string;
  note: string;
}

interface Step {
  id: string;
  order: string;
  duration: number;
  body: string;
}

export default function RecipeFields({
  ydoc,
  readOnly,
}: {
  ydoc: Y.Doc;
  readOnly: boolean;
}) {
  const fields = ydoc.getMap<unknown>('fields');
  const categories = ydoc.getMap<boolean>('categories');
  const ingredients = ydoc.getMap<Y.Map<unknown>>('ingredients');
  const steps = ydoc.getMap<Y.Map<unknown>>('steps');
  const [servings, setServings] = useState(
    typeof fields.get('servings') === 'number' ? String(fields.get('servings')) : '4',
  );
  const [prepMinutes, setPrepMinutes] = useState(
    typeof fields.get('prepMinutes') === 'number'
      ? String(fields.get('prepMinutes'))
      : '20',
  );
  const [cookMinutes, setCookMinutes] = useState(
    typeof fields.get('cookMinutes') === 'number'
      ? String(fields.get('cookMinutes'))
      : '25',
  );
  const [categoryText, setCategoryText] = useState('');
  const [ingredientRows, setIngredientRows] = useState<Ingredient[]>([]);
  const [stepRows, setStepRows] = useState<Step[]>([]);

  useEffect(() => {
    const observeFields = () => {
      setServings(
        typeof fields.get('servings') === 'number'
          ? String(fields.get('servings'))
          : '',
      );
      setPrepMinutes(
        typeof fields.get('prepMinutes') === 'number'
          ? String(fields.get('prepMinutes'))
          : '',
      );
      setCookMinutes(
        typeof fields.get('cookMinutes') === 'number'
          ? String(fields.get('cookMinutes'))
          : '',
      );
    };
    const observeIngredients = () => {
      setIngredientRows(
        Array.from(ingredients.entries()).map(([id, item]) => ({
          id,
          order: typeof item.get('order') === 'string' ? String(item.get('order')) : 'a0',
          amount: typeof item.get('amount') === 'number' ? Number(item.get('amount')) : 0,
          unit: typeof item.get('unit') === 'string' ? String(item.get('unit')) : '',
          name: typeof item.get('name') === 'string' ? String(item.get('name')) : '',
          note: typeof item.get('note') === 'string' ? String(item.get('note')) : '',
        })),
      );
    };
    const observeSteps = () => {
      setStepRows(
        Array.from(steps.entries()).map(([id, item]) => ({
          id,
          order: typeof item.get('order') === 'string' ? String(item.get('order')) : 'a0',
          duration:
            typeof item.get('duration') === 'number' ? Number(item.get('duration')) : 0,
          body: typeof item.get('body') === 'string' ? String(item.get('body')) : '',
        })),
      );
    };
    const observeCategories = () => {
      setCategoryText(
        Array.from(categories.keys()).filter((key) => categories.get(key)).join(', '),
      );
    };
    fields.observe(observeFields);
    ingredients.observeDeep(observeIngredients);
    steps.observeDeep(observeSteps);
    categories.observe(observeCategories);
    observeIngredients();
    observeSteps();
    observeCategories();
    return () => {
      fields.unobserve(observeFields);
      ingredients.unobserveDeep(observeIngredients);
      steps.unobserveDeep(observeSteps);
      categories.unobserve(observeCategories);
    };
  }, [categories, fields, ingredients, steps]);

  const setField = (key: 'servings' | 'prepMinutes' | 'cookMinutes', value: string) => {
    if (readOnly) return;
    const number = Number(value);
    ydoc.transact(() => {
      fields.set(key, Number.isInteger(number) && number >= 0 ? number : 0);
    });
  };

  const addIngredient = () => {
    if (readOnly) return;
    const id = crypto.randomUUID();
    const item = new Y.Map<unknown>();
    item.set('order', `a${ingredients.size}`);
    item.set('amount', 1);
    item.set('unit', 'unidad');
    item.set('name', '');
    item.set('note', '');
    ydoc.transact(() => ingredients.set(id, item));
  };

  const updateIngredient = (id: string, key: string, value: string) => {
    if (readOnly) return;
    const item = ingredients.get(id);
    if (!item) return;
    ydoc.transact(() => {
      item.set(key, key === 'amount' ? Math.max(0, Number(value) || 0) : value);
    });
  };

  const removeIngredient = (id: string) => {
    if (readOnly) return;
    ydoc.transact(() => ingredients.delete(id));
  };

  const addStep = () => {
    if (readOnly) return;
    const id = crypto.randomUUID();
    const item = new Y.Map<unknown>();
    item.set('order', `a${steps.size}`);
    item.set('duration', 0);
    item.set('body', '');
    ydoc.transact(() => steps.set(id, item));
  };

  const updateStep = (id: string, key: 'duration' | 'body', value: string) => {
    if (readOnly) return;
    const item = steps.get(id);
    if (!item) return;
    ydoc.transact(() => {
      item.set(key, key === 'duration' ? Math.max(0, Number(value) || 0) : value);
    });
  };

  const removeStep = (id: string) => {
    if (readOnly) return;
    ydoc.transact(() => steps.delete(id));
  };

  return (
    <section className="grid gap-6 rounded-2xl border border-slate-800 bg-slate-950/40 p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ['servings', 'Porciones', servings, setServings],
          ['prepMinutes', 'Preparación (min)', prepMinutes, setPrepMinutes],
          ['cookMinutes', 'Cocción (min)', cookMinutes, setCookMinutes],
        ].map(([key, label, value, setter]) => (
          <label key={String(key)} className="text-sm text-slate-400">
            {String(label)}
            <input
              type="number"
              min="0"
              value={String(value)}
              disabled={readOnly}
              onChange={(event) => {
                const next = event.target.value;
                (setter as (value: string) => void)(next);
                setField(
                  key as 'servings' | 'prepMinutes' | 'cookMinutes',
                  next,
                );
              }}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
            />
          </label>
        ))}
      </div>

      <label className="text-sm text-slate-400">
        Categorías
        <input
          value={categoryText}
          disabled={readOnly}
          onChange={(event) => {
            if (readOnly) return;
            const value = event.target.value;
            setCategoryText(value);
            ydoc.transact(() => {
              for (const key of Array.from(categories.keys())) categories.delete(key);
              for (const category of value.split(',').map((item) => item.trim()).filter(Boolean)) {
                categories.set(category, true);
              }
            });
          }}
          placeholder="Separadas por coma"
          className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
        />
      </label>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Ingredientes</h2>
          <button type="button" disabled={readOnly} onClick={addIngredient} className="text-sm text-emerald-300">
            Agregar
          </button>
        </div>
        <div className="space-y-2">
          {ingredientRows.map((ingredient) => (
            <div key={ingredient.id} className="grid gap-2 sm:grid-cols-[80px_100px_1fr_1fr_auto]">
              <input
                aria-label="Cantidad"
                type="number"
                value={ingredient.amount}
                disabled={readOnly}
                onChange={(event) => updateIngredient(ingredient.id, 'amount', event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"
              />
              <input
                aria-label="Unidad"
                value={ingredient.unit}
                disabled={readOnly}
                onChange={(event) => updateIngredient(ingredient.id, 'unit', event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"
              />
              <input
                aria-label="Ingrediente"
                value={ingredient.name}
                disabled={readOnly}
                onChange={(event) => updateIngredient(ingredient.id, 'name', event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"
              />
              <input
                aria-label="Nota"
                value={ingredient.note}
                disabled={readOnly}
                onChange={(event) => updateIngredient(ingredient.id, 'note', event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"
              />
              <button type="button" disabled={readOnly} onClick={() => removeIngredient(ingredient.id)} className="text-rose-300">
                Quitar
              </button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Pasos</h2>
          <button type="button" disabled={readOnly} onClick={addStep} className="text-sm text-emerald-300">
            Agregar
          </button>
        </div>
        <div className="space-y-3">
          {stepRows.map((step, index) => (
            <div key={step.id} className="grid gap-2 sm:grid-cols-[80px_1fr_auto]">
              <input
                aria-label={`Duración paso ${index + 1}`}
                type="number"
                value={step.duration}
                disabled={readOnly}
                onChange={(event) => updateStep(step.id, 'duration', event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"
              />
              <textarea
                aria-label={`Paso ${index + 1}`}
                value={step.body}
                disabled={readOnly}
                onChange={(event) => updateStep(step.id, 'body', event.target.value)}
                className="min-h-20 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"
              />
              <button type="button" disabled={readOnly} onClick={() => removeStep(step.id)} className="text-rose-300">
                Quitar
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
