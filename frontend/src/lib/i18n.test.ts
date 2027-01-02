import { describe, expect, it } from 'vitest';
import { extraEn, extraEs } from './i18nExtra';
import { translate } from './i18n';

describe('i18n ES/EN', () => {
  it('mantiene las mismas claves en los diccionarios extra', () => {
    expect(Object.keys(extraEn).sort()).toEqual(Object.keys(extraEs).sort());
  });

  it('traduce claves al inglés y al español', () => {
    expect(translate('en', 'editor.bold')).toBe('Bold');
    expect(translate('es', 'editor.bold')).toBe('Negrita');
    expect(translate('en', 'doc.wordsLabel', { count: 3 })).toBe('3 words');
  });
});
