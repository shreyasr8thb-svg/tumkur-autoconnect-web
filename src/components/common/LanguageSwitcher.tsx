import { Globe } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { LOCALE_OPTIONS } from '../../i18n/translations.ts';
import type { Locale } from '../../types/contracts.ts';

export default function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useI18n();

  if (compact) {
    return (
      <label className="liquid-glass" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 10px', minHeight: 40, borderRadius: 9999 }}>
        <Globe size={15} aria-hidden="true" />
        <select
          aria-label="Language"
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-main)',
            fontFamily: 'var(--font-main)',
            fontWeight: 600,
            fontSize: '0.8rem',
            cursor: 'pointer',
            outline: 'none',
          }}
        >
          {LOCALE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code} style={{ color: '#10243E', background: '#F5F7FA' }}>
              {opt.nativeLabel}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <div role="group" aria-label="Choose language" style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 9999, background: 'var(--bg-dark)', border: '1px solid var(--border)' }}>
      {LOCALE_OPTIONS.map((opt) => {
        const active = locale === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLocale(opt.code)}
            aria-pressed={active}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 9999,
              border: 'none',
              background: active ? 'var(--primary)' : 'transparent',
              color: active ? '#fff' : 'var(--text-muted)',
              fontFamily: 'var(--font-main)',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {opt.nativeLabel}
          </button>
        );
      })}
    </div>
  );
}
