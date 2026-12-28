export interface TemplateCard {
  key: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  sampleTitle: string;
}

export const TEMPLATE_CARDS: TemplateCard[] = [
  { key: 'free', name: 'En blanco', description: 'Empieza desde cero y escribe lo que necesites.', icon: '📄', category: 'General', sampleTitle: 'Documento sin título' },
  { key: 'cooking', name: 'Receta', description: 'Ingredientes, pasos y tiempos de cocina.', icon: '🍳', category: 'Cocina', sampleTitle: 'Mi receta' },
  { key: 'wiki', name: 'Wiki / ficha', description: 'Artículos conectados con campos y relaciones.', icon: '🧩', category: 'Conocimiento', sampleTitle: 'Nueva ficha' },
  { key: 'meeting-notes', name: 'Notas de reunión', description: 'Agenda, acuerdos y pendientes.', icon: '📝', category: 'Trabajo', sampleTitle: 'Reunión' },
  { key: 'student-notes', name: 'Apuntes de estudio', description: 'Resúmenes y conceptos clave para estudiar.', icon: '🎓', category: 'Estudio', sampleTitle: 'Apuntes' },
  { key: 'project-brief', name: 'Brief de proyecto', description: 'Objetivos, alcance y próximos pasos.', icon: '📌', category: 'Trabajo', sampleTitle: 'Brief del proyecto' },
  { key: 'letter', name: 'Carta / documento', description: 'Una carta formal o comunicación importante.', icon: '✉️', category: 'Documentos', sampleTitle: 'Carta' },
  { key: 'birthday-card', name: 'Tarjeta de cumpleaños', description: 'Un mensaje especial para alguien.', icon: '🎂', category: 'Personal', sampleTitle: 'Feliz cumpleaños' },
  { key: 'game-guide', name: 'Guía de juego', description: 'Estrategias, personajes y secretos.', icon: '🎮', category: 'Gaming', sampleTitle: 'Guía de juego' },
  { key: 'travel-plan', name: 'Plan de viaje', description: 'Itinerario, reservas y lugares a visitar.', icon: '🧳', category: 'Personal', sampleTitle: 'Mi viaje' },
  { key: 'reading-journal', name: 'Diario de lectura', description: 'Libros, ideas y citas para recordar.', icon: '📚', category: 'Estudio', sampleTitle: 'Diario de lectura' },
  { key: 'fitness-log', name: 'Rutina / bienestar', description: 'Entrenamientos, metas y seguimiento.', icon: '💪', category: 'Personal', sampleTitle: 'Mi rutina' },
  { key: 'product-catalog', name: 'Catálogo de productos', description: 'Fichas con fotos y detalles de productos.', icon: '🛍️', category: 'Trabajo', sampleTitle: 'Catálogo' },
  { key: 'budget', name: 'Presupuesto', description: 'Ingresos, gastos y seguimiento para ordenar tus finanzas.', icon: '💶', category: 'Finanzas', sampleTitle: 'Mi presupuesto' },
  { key: 'event-plan', name: 'Plan de evento', description: 'Organiza invitados, cronograma y tareas de un evento.', icon: '🎉', category: 'Eventos', sampleTitle: 'Plan del evento' },
  { key: 'habit-tracker', name: 'Seguimiento de hábitos', description: 'Metas, hábitos diarios y notas de progreso personal.', icon: '🌱', category: 'Bienestar', sampleTitle: 'Mis hábitos' },
];

export const WIKI_TEMPLATE_KEYS = new Set([
  'wiki',
  'game-guide',
  'product-catalog',
  'student-notes',
  'project-brief',
  'reading-journal',
  'budget',
  'habit-tracker',
]);

export const TEMPLATE_CATEGORIES = Array.from(new Set(TEMPLATE_CARDS.map((card) => card.category)));

const RECENT_TEMPLATES_KEY = 'coopedocs.recentTemplates';

export function loadRecentTemplates(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((key): key is string => typeof key === 'string' && TEMPLATE_CARDS.some((card) => card.key === key))
      .slice(0, 6);
  } catch {
    return [];
  }
}

export function recordRecentTemplate(key: string): void {
  if (!TEMPLATE_CARDS.some((card) => card.key === key)) return;
  try {
    const next = [key, ...loadRecentTemplates().filter((item) => item !== key)].slice(0, 6);
    window.localStorage.setItem(RECENT_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // almacenamiento no disponible
  }
}
