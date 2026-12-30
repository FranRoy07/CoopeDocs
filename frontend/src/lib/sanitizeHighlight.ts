/**
 * Sanitiza el HTML de resaltado de búsqueda.
 * Solo conserva etiquetas <mark> sin atributos; el resto del contenido se
 * reconstruye como texto plano escapado (defensa en profundidad contra XSS).
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeSafeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }
  const element = node as Element;
  const children = Array.from(element.childNodes).map(serializeSafeNode).join('');
  if (element.tagName === 'MARK') {
    return `<mark>${children}</mark>`;
  }
  return children;
}

export function sanitizeHighlightHtml(input: string): string {
  const raw = String(input ?? '');
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(raw);
  }
  const parsed = new DOMParser().parseFromString(`<body>${raw}</body>`, 'text/html');
  return Array.from(parsed.body.childNodes).map(serializeSafeNode).join('');
}
