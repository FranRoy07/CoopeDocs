import { LANGUAGE_LABELS, useI18n, type Language } from '../lib/i18n';

export default function LanguagePicker() {
  const { language, setLanguage, t } = useI18n();
  return (
    <label className="inline-flex items-center">
      <span className="sr-only">{t('app.language')}</span>
      <select
        aria-label={t('app.language')}
        value={language}
        onChange={(event) => setLanguage(event.target.value as Language)}
        className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300 outline-none focus:border-[var(--app-accent)]"
      >
        {(Object.keys(LANGUAGE_LABELS) as Language[]).map((code) => (
          <option key={code} value={code}>
            {code.toUpperCase()} · {LANGUAGE_LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
