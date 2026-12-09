import type { ReaderSettings } from '../domain/models';

const SETTINGS_STORAGE_KEY = 'folio.reader.settings.v3';
const APP_THEME_STORAGE_KEY = 'folio.app.theme.v3';

export type AppTheme = 'light' | 'dark';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  fontSize: 100,
  fontFamily: 'serif',
  flow: 'paginated',
};

export function loadAppTheme(): AppTheme {
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveAppTheme(theme: AppTheme): void {
  try {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function loadReaderSettings(): ReaderSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_READER_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      theme:
        parsed.theme === 'light' ||
        parsed.theme === 'sepia' ||
        parsed.theme === 'dark'
          ? parsed.theme
          : DEFAULT_READER_SETTINGS.theme,
      fontSize:
        typeof parsed.fontSize === 'number' &&
        parsed.fontSize >= 70 &&
        parsed.fontSize <= 180
          ? parsed.fontSize
          : DEFAULT_READER_SETTINGS.fontSize,
      fontFamily:
        parsed.fontFamily === 'serif' ||
        parsed.fontFamily === 'sans' ||
        parsed.fontFamily === 'mono'
          ? parsed.fontFamily
          : DEFAULT_READER_SETTINGS.fontFamily,
      flow:
        parsed.flow === 'paginated' || parsed.flow === 'scrolled-doc'
          ? parsed.flow
          : DEFAULT_READER_SETTINGS.flow,
    };
  } catch {
    return { ...DEFAULT_READER_SETTINGS };
  }
}

export function saveReaderSettings(settings: ReaderSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}
