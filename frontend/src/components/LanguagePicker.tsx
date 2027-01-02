import { useI18n, type Language } from '../lib/i18n';

const VISIBLE_LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
];

export default function LanguagePicker() {
  const { language, setLanguage, t } = useI18n();
  return (
    <label className="inline-flex items-center">
      <span className="sr-only">{t('app.language')}</span>
      <select
        aria-label={t('app.language')}
        value={language === 'en' ? 'en' : 'es'}
        onChange={(event) => setLanguage(event.target.value as Language)}
        className="rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
      >
        {VISIBLE_LANGUAGES.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
