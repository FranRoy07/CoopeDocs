import { describe, expect, it } from 'vitest';
import { sanitizeHighlightHtml } from './sanitizeHighlight';

describe('sanitizeHighlightHtml', () => {
  it('conserva solo <mark> sin atributos', () => {
    expect(sanitizeHighlightHtml('Título con <mark>harina</mark>')).toBe(
      'Título con <mark>harina</mark>',
    );
    expect(sanitizeHighlightHtml('<mark onclick="alert(1)">hola</mark>')).toBe(
      '<mark>hola</mark>',
    );
  });

  it('neutraliza etiquetas y atributos peligrosos', () => {
    expect(sanitizeHighlightHtml('<img src=x onerror=alert(1)>texto')).toBe('texto');
    expect(sanitizeHighlightHtml('<script>alert(1)</script>')).toBe('alert(1)');
    expect(sanitizeHighlightHtml('<a href="javascript:alert(1)">enlace</a>')).toBe('enlace');
    expect(sanitizeHighlightHtml('<mark><svg onload=alert(1)></mark>')).toBe(
      '<mark></mark>',
    );
  });

  it('conserva entidades y símbolos legítimos', () => {
    expect(sanitizeHighlightHtml('A &amp; B &lt; C')).toBe('A &amp; B &lt; C');
    expect(sanitizeHighlightHtml('&lt;mark&gt;literal')).toBe('&lt;mark&gt;literal');
  });
});
