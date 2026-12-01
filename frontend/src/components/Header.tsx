import { languages, useI18n, type TranslationKey } from '../i18n';
import type { Settings, ThemeSetting } from '../settings';
import Icon from './Icon';

type HeaderProps = {
  settings: Settings;
  onOpenSearch: () => void;
  onOpenAbout: () => void;
  menuTitle: string;
  menuExpanded: boolean;
  onToggleSidebar: () => void;
  onHome: () => void;
};

const themeOptions: { value: ThemeSetting; icon: string; title: TranslationKey }[] = [
  { value: 'light', icon: 'sun', title: 'header.themeLight' },
  { value: 'dark', icon: 'moon', title: 'header.themeDark' },
  { value: 'system', icon: 'monitor', title: 'header.themeSystem' },
];

/**
 * Renders the sticky application header with the menu toggle, search, font size, theme, language
 * and about controls.
 * @param props Header settings, menu toggle state and callbacks.
 * @returns The application header.
 */
const Header = ({ settings, menuTitle, menuExpanded, onOpenSearch, onOpenAbout, onToggleSidebar, onHome }: HeaderProps) => {
  const { language, setLanguage, t } = useI18n();
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  return <header className="app-header">
    <button className="icon-button sidebar-toggle" onClick={onToggleSidebar} title={menuTitle} aria-label={menuTitle} aria-expanded={menuExpanded}><Icon name="menu" size={18} /></button>
    <a className="brand" href="/" onClick={(event) => { event.preventDefault(); onHome(); }}>
      <img className="brand-logo" src={settings.resolvedTheme === 'dark' ? '/logo-white.svg' : '/logo-black.svg'} alt="" aria-hidden="true" />
      <span className="brand-name">Cat Doc</span>
    </a>
    <button className="search-trigger" onClick={onOpenSearch} aria-label={t('header.search')}>
      <Icon name="search" />
      <span className="search-trigger-text">{t('header.search')}</span>
      <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
    </button>
    <div className="header-actions">
      <div className="segmented font-controls" role="group" aria-label={t('header.fontSize')}>
        <button onClick={() => settings.changeFontScale(-1)} disabled={!settings.canDecreaseFont} title={t('header.fontSmaller')} aria-label={t('header.fontSmaller')}><span className="font-step small">A</span></button>
        <button className="font-value" onClick={settings.resetFontScale} title={t('header.fontReset')}>{Math.round(settings.fontScale)}%</button>
        <button onClick={() => settings.changeFontScale(1)} disabled={!settings.canIncreaseFont} title={t('header.fontLarger')} aria-label={t('header.fontLarger')}><span className="font-step large">A</span></button>
      </div>
      <div className="segmented" role="radiogroup" aria-label={t('header.theme')}>
        {themeOptions.map((option) => <button
          key={option.value}
          role="radio"
          aria-checked={settings.theme === option.value}
          className={settings.theme === option.value ? 'active' : ''}
          onClick={() => settings.setTheme(option.value)}
          title={t(option.title)}
          aria-label={t(option.title)}
        ><Icon name={option.icon} /></button>)}
      </div>
      <div className="segmented language-switch" role="radiogroup" aria-label={t('header.language')}>
        {languages.map((option) => <button
          key={option.value}
          role="radio"
          lang={option.value}
          aria-checked={language === option.value}
          className={language === option.value ? 'active' : ''}
          onClick={() => setLanguage(option.value)}
          title={option.name}
        >{option.label}</button>)}
      </div>
      <button className="icon-button" onClick={onOpenAbout} title={t('header.about')} aria-label={t('header.about')}><Icon name="info" size={18} /></button>
    </div>
  </header>;
};

export default Header;
