import * as Y from 'yjs';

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

const seeds: Record<string, TemplateSeed> = {
  free: { bodyHtml: '<p></p>' },
  cooking: {
    bodyHtml: '<h2>Descripción</h2><p>Una receta deliciosa y fácil de preparar.</p><h2>Notas</h2><p>Consejos, variantes o acompañamientos.</p>',
    fields: { servings: 4, prepMinutes: 15, cookMinutes: 20 },
    categories: ['casera'],
    ingredients: [
      { name: 'Ingrediente 1', amount: 1, unit: 'unidad', note: '' },
      { name: 'Ingrediente 2', amount: 200, unit: 'g', note: '' },
      { name: 'Ingrediente 3', amount: 1, unit: 'cda', note: 'al gusto' },
    ],
    steps: [
      { body: 'Preparar los ingredientes y tener todo listo.', duration: 5 },
      { body: 'Cocinar siguiendo el paso principal de la receta.', duration: 15 },
      { body: 'Servir y disfrutar.', duration: 2 },
    ],
  },
  wiki: {
    bodyHtml: '<h2>Resumen</h2><p>Describe aquí de qué trata esta ficha.</p><h2>Detalles</h2><p>Agrega contexto, información importante y referencias.</p><h2>Notas</h2><p>Observaciones adicionales.</p>',
    categories: ['general'],
    attributes: [
      { key: 'Tipo', type: 'text', value: '' },
      { key: 'Estado', type: 'text', value: '' },
    ],
  },
  'meeting-notes': {
    bodyHtml: '<h2>Fecha y asistentes</h2><p><strong>Fecha:</strong> </p><p><strong>Asistentes:</strong> </p><h2>Agenda</h2><ul><li><p>Tema 1</p></li><li><p>Tema 2</p></li></ul><h2>Acuerdos</h2><ul><li><p></p></li></ul><h2>Pendientes</h2><ul><li><p>[ ] Responsable — tarea</p></li></ul>',
    categories: ['reunión'],
  },
  'student-notes': {
    bodyHtml: '<h2>Tema</h2><p></p><h2>Ideas clave</h2><ul><li><p></p></li></ul><h2>Resumen</h2><p></p><h2>Preguntas / repaso</h2><ul><li><p></p></li></ul>',
    categories: ['estudio'],
    attributes: [
      { key: 'Materia', type: 'text', value: '' },
      { key: 'Prioridad', type: 'text', value: 'media' },
    ],
  },
  'project-brief': {
    bodyHtml: '<h2>Objetivo</h2><p></p><h2>Alcance</h2><ul><li><p></p></li></ul><h2>Entregables</h2><ul><li><p></p></li></ul><h2>Responsables</h2><p></p><h2>Próximos pasos</h2><ul><li><p>[ ] </p></li></ul>',
    categories: ['proyecto'],
    attributes: [{ key: 'Estado', type: 'text', value: 'en marcha' }],
  },
  letter: {
    bodyHtml: '<p>[Lugar y fecha]</p><p></p><p><strong>Para:</strong> [Nombre / destinatario]</p><p><strong>Asunto:</strong> [Asunto]</p><p></p><p>Estimado/a:</p><p></p><p>[Cuerpo de la carta]</p><p></p><p>Atentamente,</p><p>[Tu nombre]</p>',
    categories: ['carta'],
  },
  'birthday-card': {
    bodyHtml: '<h2>¡Feliz cumpleaños! 🎉</h2><p>Querido/a [nombre],</p><p></p><p>[Escribe aquí tu mensaje especial.]</p><p></p><p>Con cariño,</p><p>[Tu nombre]</p>',
    categories: ['personal'],
  },
  'game-guide': {
    bodyHtml: '<h2>Resumen del juego</h2><p></p><h2>Objetivo</h2><p></p><h2>Consejos / estrategia</h2><ul><li><p></p></li></ul><h2>Personajes / ítems</h2><ul><li><p></p></li></ul><h2>Secretos o notas</h2><p></p>',
    categories: ['juego'],
    attributes: [
      { key: 'Juego', type: 'text', value: '' },
      { key: 'Dificultad', type: 'text', value: 'media' },
    ],
  },
  'travel-plan': {
    bodyHtml: '<h2>Destino y fechas</h2><p><strong>Destino:</strong> </p><p><strong>Fechas:</strong> </p><h2>Itinerario</h2><ul><li><p>Día 1: </p></li><li><p>Día 2: </p></li></ul><h2>Reservas</h2><ul><li><p></p></li></ul><h2>Para llevar</h2><ul><li><p></p></li></ul>',
    categories: ['viaje'],
  },
  'reading-journal': {
    bodyHtml: '<h2>Libro</h2><p><strong>Título:</strong> </p><p><strong>Autor:</strong> </p><h2>Ideas principales</h2><ul><li><p></p></li></ul><h2>Citas favoritas</h2><blockquote><p></p></blockquote><h2>Mi opinión</h2><p></p>',
    categories: ['lectura'],
    attributes: [
      { key: 'Autor', type: 'text', value: '' },
      { key: 'Valoración', type: 'number', value: '0' },
    ],
  },
  'fitness-log': {
    bodyHtml: '<h2>Objetivo</h2><p></p><h2>Rutina</h2><ul><li><p>Ejercicio — series/reps</p></li></ul><h2>Seguimiento</h2><p><strong>Fecha:</strong> </p><p><strong>Notas:</strong> </p>',
    categories: ['bienestar'],
  },
  'product-catalog': {
    bodyHtml: '<h2>Producto / servicio</h2><p><strong>Nombre:</strong> </p><p><strong>Precio:</strong> </p><p><strong>Descripción:</strong> </p><h2>Características</h2><ul><li><p></p></li></ul><h2>Notas</h2><p></p>',
    categories: ['catálogo'],
    attributes: [
      { key: 'Precio', type: 'number', value: '0' },
      { key: 'Disponible', type: 'boolean', value: 'true' },
    ],
  },
  budget: {
    bodyHtml: '<h2>Resumen del período</h2><p><strong>Periodo:</strong> </p><p><strong>Moneda:</strong> </p><h2>Ingresos</h2><ul><li><p>Concepto — monto</p></li></ul><h2>Gastos</h2><ul><li><p>Concepto — monto</p></li></ul><h2>Ahorro y notas</h2><p></p>',
    categories: ['finanzas'],
    attributes: [
      { key: 'Moneda', type: 'text', value: '' },
      { key: 'Periodo', type: 'date', value: '' },
    ],
  },
  'event-plan': {
    bodyHtml: '<h2>Datos del evento</h2><p><strong>Fecha:</strong> </p><p><strong>Lugar:</strong> </p><h2>Invitados</h2><ul><li><p>Nombre — confirmación</p></li></ul><h2>Cronograma</h2><ul><li><p>Horario — actividad</p></li></ul><h2>Presupuesto</h2><p></p><h2>Pendientes</h2><ul><li><p>[ ] Responsable — tarea</p></li></ul>',
    categories: ['evento'],
  },
  'habit-tracker': {
    bodyHtml: '<h2>Objetivo</h2><p></p><h2>Hábitos diarios</h2><ul><li><p>Hábito — frecuencia</p></li></ul><h2>Seguimiento semanal</h2><ul><li><p>Lunes</p></li><li><p>Martes</p></li></ul><h2>Reflexiones</h2><p></p>',
    categories: ['bienestar', 'hábitos'],
    attributes: [
      { key: 'Meta', type: 'text', value: '' },
      { key: 'Frecuencia', type: 'text', value: 'diaria' },
    ],
  },
};

export function getTemplateSeed(templateKey?: string): TemplateSeed {
  if (!templateKey) return seeds.free ?? { bodyHtml: '<p></p>' };
  return seeds[templateKey] ?? seeds.free ?? { bodyHtml: '<p></p>' };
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
        if (!fields.has(key)) fields.set(key, value as never);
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
