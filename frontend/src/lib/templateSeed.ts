export type TemplateKey = string;

export interface TemplateSeed {
  bodyHtml: string;
  fields?: Record<string, unknown>;
  ingredients?: Array<{ name: string; amount?: number; unit?: string; note?: string }>;
  steps?: Array<{ body: string; duration?: number }>;
  categories?: string[];
  attributes?: Array<{ id: string; label: string; value: string }>;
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
      { id: 'tipo', label: 'Tipo', value: '' },
      { id: 'estado', label: 'Estado', value: '' },
    ],
  },
  'meeting-notes': {
    bodyHtml: '<h2>Fecha y asistentes</h2><p><strong>Fecha:</strong> </p><p><strong>Asistentes:</strong> </p><h2>Agenda</h2><ul><li><p>Tema 1</p></li><li><p>Tema 2</p></li></ul><h2>Acuerdos</h2><ul><li><p></p></li></ul><h2>Pendientes</h2><ul><li><p>[ ] Responsable — tarea</p></li></ul>',
    categories: ['reunión'],
  },
  'student-notes': {
    bodyHtml: '<h2>Tema</h2><p></p><h2>Ideas clave</h2><ul><li><p></p></li></ul><h2>Resumen</h2><p></p><h2>Preguntas / repaso</h2><ul><li><p></p></li></ul>',
    categories: ['estudio'],
  },
  'project-brief': {
    bodyHtml: '<h2>Objetivo</h2><p></p><h2>Alcance</h2><ul><li><p></p></li></ul><h2>Entregables</h2><ul><li><p></p></li></ul><h2>Responsables</h2><p></p><h2>Próximos pasos</h2><ul><li><p>[ ] </p></li></ul>',
    categories: ['proyecto'],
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
  },
  'travel-plan': {
    bodyHtml: '<h2>Destino y fechas</h2><p><strong>Destino:</strong> </p><p><strong>Fechas:</strong> </p><h2>Itinerario</h2><ul><li><p>Día 1: </p></li><li><p>Día 2: </p></li></ul><h2>Reservas</h2><ul><li><p></p></li></ul><h2>Para llevar</h2><ul><li><p></p></li></ul>',
    categories: ['viaje'],
  },
  'reading-journal': {
    bodyHtml: '<h2>Libro</h2><p><strong>Título:</strong> </p><p><strong>Autor:</strong> </p><h2>Ideas principales</h2><ul><li><p></p></li></ul><h2>Citas favoritas</h2><blockquote><p></p></blockquote><h2>Mi opinión</h2><p></p>',
    categories: ['lectura'],
  },
  'fitness-log': {
    bodyHtml: '<h2>Objetivo</h2><p></p><h2>Rutina</h2><ul><li><p>Ejercicio — series/reps</p></li></ul><h2>Seguimiento</h2><p><strong>Fecha:</strong> </p><p><strong>Notas:</strong> </p>',
    categories: ['bienestar'],
  },
  'product-catalog': {
    bodyHtml: '<h2>Producto / servicio</h2><p><strong>Nombre:</strong> </p><p><strong>Precio:</strong> </p><p><strong>Descripción:</strong> </p><h2>Características</h2><ul><li><p></p></li></ul><h2>Notas</h2><p></p>',
    categories: ['catálogo'],
  },
};

export function getTemplateSeed(templateKey?: string): TemplateSeed {
  if (!templateKey) return seeds.free ?? { bodyHtml: '<p></p>' };
  return seeds[templateKey] ?? seeds.free ?? { bodyHtml: '<p></p>' };
}
