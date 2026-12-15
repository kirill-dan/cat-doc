import { useEffect, useState } from 'react';

export type ThemeSetting = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const fontScales = [87.5, 93.75, 100, 106.25, 112.5, 125] as const;
const defaultFontScale = 100;
const sidebarWidthKey = 'catdoc.sidebarWidth';

/**
 * Reads a value from localStorage and ignores storage errors.
 * @param key Storage key.
 * @returns Stored value or null.
 */
const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Writes a value to localStorage and ignores storage errors.
 * @param key Storage key.
 * @param value Value to store.
 * @returns void
 */
const writeStorage = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private mode; settings then live for the session only.
  }
};

/**
 * Keeps a string setting in React state and mirrors it to localStorage.
 * @param key Storage key.
 * @param fallback Default value.
 * @param isValid Validates a stored value.
 * @returns The current value and its setter.
 */
const useStoredValue = <T extends string>(key: string, fallback: T, isValid: (value: string) => boolean): [T, (value: T) => void] => {
  const [value, setValue] = useState<T>(() => {
    const stored = readStorage(key);
    return stored !== null && isValid(stored) ? stored as T : fallback;
  });
  useEffect(() => writeStorage(key, value), [key, value]);
  return [value, setValue];
};

/**
 * Tracks the operating system color scheme.
 * @returns Whether the system prefers a dark color scheme.
 */
const useSystemDark = (): boolean => {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    /**
     * Updates the state after a system color scheme change.
     * @param event Media query change event.
     * @returns void
     */
    const update = (event: MediaQueryListEvent): void => setDark(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return dark;
};

/**
 * Provides the user interface settings stored in localStorage and applies theme and font size
 * to the document element.
 * @returns Settings values and setters.
 */
export const useSettings = () => {
  const [theme, setTheme] = useStoredValue<ThemeSetting>('catdoc.theme', 'system', (value) => ['light', 'dark', 'system'].includes(value));
  const [fontScaleValue, setFontScaleValue] = useStoredValue<string>('catdoc.fontScale', String(defaultFontScale), (value) => fontScales.map(String).includes(value));
  const [docNavCollapsed, setDocNavCollapsedValue] = useStoredValue<string>('catdoc.docNavCollapsed', 'false', (value) => value === 'true' || value === 'false');
  const [sidebarCollapsed, setSidebarCollapsedValue] = useStoredValue<string>('catdoc.sidebarCollapsed', 'false', (value) => value === 'true' || value === 'false');
  const [sidebarWidthValue, setSidebarWidthValue] = useStoredValue<string>(sidebarWidthKey, '', (value) => value === '' || /^[1-9]\d*$/.test(value));
  const systemDark = useSystemDark();
  const resolvedTheme: ResolvedTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  const fontScale = Number(fontScaleValue);
  const sidebarWidth = sidebarWidthValue === '' ? null : Number(sidebarWidthValue);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${fontScale}%`;
  }, [fontScale]);
  useEffect(() => {
    // A width saved on a wide window must not take more than half of a narrower window.
    if (sidebarWidth === null) document.documentElement.style.removeProperty('--sidebar-w');
    else document.documentElement.style.setProperty('--sidebar-w', `min(${sidebarWidth}px, 50vw)`);
  }, [sidebarWidth]);

  /**
   * Moves the font size one step up or down.
   * @param direction 1 to enlarge the font, -1 to reduce it.
   * @returns void
   */
  const changeFontScale = (direction: 1 | -1): void => {
    const index = fontScales.indexOf(fontScale as typeof fontScales[number]);
    const next = fontScales[Math.min(fontScales.length - 1, Math.max(0, (index < 0 ? fontScales.indexOf(defaultFontScale) : index) + direction))];
    setFontScaleValue(String(next));
  };

  return {
    theme,
    setTheme,
    resolvedTheme,
    fontScale,
    canDecreaseFont: fontScale > fontScales[0],
    canIncreaseFont: fontScale < fontScales[fontScales.length - 1],
    changeFontScale,
    resetFontScale: () => setFontScaleValue(String(defaultFontScale)),
    docNavCollapsed: docNavCollapsed === 'true',
    setDocNavCollapsed: (value: boolean) => setDocNavCollapsedValue(String(value)),
    sidebarCollapsed: sidebarCollapsed === 'true',
    setSidebarCollapsed: (value: boolean) => setSidebarCollapsedValue(String(value)),
    sidebarWidth,
    setSidebarWidth: (value: number) => setSidebarWidthValue(String(Math.round(value))),
    resetSidebarWidth: () => setSidebarWidthValue(''),
  };
};

export type Settings = ReturnType<typeof useSettings>;
