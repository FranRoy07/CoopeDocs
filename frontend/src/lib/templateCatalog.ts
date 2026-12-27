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
];
