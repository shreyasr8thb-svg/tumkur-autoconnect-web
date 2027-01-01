import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useI18n } from '../i18n/I18nContext.tsx';

export default function ThemeToggle({ compact = false }) {
  const { toggleTheme, isDark } = useTheme();
  const { t } = useI18n();

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
        title={isDark ? t('darkMode') : t('lightMode')}
        className="theme-toggle-btn"
      >
        {isDark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      className="theme-toggle-pill"
    >
      <span className="theme-toggle-track">
        <span className={`theme-toggle-thumb ${isDark ? 'dark' : 'light'}`}>
          {isDark ? <Moon size={13} /> : <Sun size={13} />}
        </span>
      </span>
      <span>{isDark ? t('darkMode') : t('lightMode')}</span>
    </button>
  );
}
