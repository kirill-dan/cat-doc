import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import Icon from './Icon';

/**
 * Renders the dialog that explains what Cat Doc is and who wrote it.
 * @param props Dialog state, active theme and close callback.
 * @returns The about dialog or nothing when closed.
 */
const AboutDialog = ({ open, dark, onClose }: { open: boolean; dark: boolean; onClose: () => void }) => {
  const { t } = useI18n();
  const [version, setVersion] = useState(__APP_VERSION__);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    /**
     * Loads the version reported by the running backend.
     * @returns Promise<void>
     */
    const loadVersion = async (): Promise<void> => {
      try {
        const response = await fetch('/api/version');
        if (!response.ok) return;
        const result = await response.json() as { version?: string };
        if (!cancelled && result.version) setVersion(result.version);
      } catch {
        // Keep the build-time version when the backend version endpoint is unavailable.
      }
    };
    void loadVersion();
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    /**
     * Closes the dialog on Escape.
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title">
      <button className="icon-button dialog-close" onClick={onClose} aria-label={t('about.close')}><Icon name="close" /></button>
      <div className="about-head">
        <img src={dark ? '/logo-white.svg' : '/logo-black.svg'} alt="" aria-hidden="true" />
        <div>
          <h2 id="about-title">Cat Doc</h2>
          <p>{t('about.subtitle')}</p>
        </div>
      </div>
      <p>{t('about.version', { version })}</p>
      <section>
        <h3>{t('about.whatTitle')}</h3>
        <p>{t('about.what')}</p>
      </section>
      <section>
        <h3>{t('about.whyTitle')}</h3>
        <ul>
          <li>{t('about.why1')}</li>
          <li>{t('about.why2')}</li>
          <li>{t('about.why3')}</li>
        </ul>
      </section>
      <section className="about-author">
        <h3>{t('about.author')}</h3>
        <p><strong>{t('about.authorName')}</strong></p>
        <p>
          <a href="https://cleverman.org" target="_blank" rel="noreferrer">cleverman.org <Icon name="external" size={12} /></a>
          <span aria-hidden="true"> · </span>
          <a href="mailto:k.danilevsky@gmail.com">k.danilevsky@gmail.com</a>
        </p>
        <p><a href="https://github.com/kirill-dan/cat-doc" target="_blank" rel="noreferrer">{t('about.repository')} <Icon name="external" size={12} /></a></p>
        <p><a href="https://github.com/kirill-dan/cat-doc/blob/main/LICENSE" target="_blank" rel="noreferrer">{t('about.license')} <Icon name="external" size={12} /></a></p>
        <p><a href="https://github.com/kirill-dan/cat-doc/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer">{t('about.changelog')} <Icon name="external" size={12} /></a></p>
      </section>
    </div>
  </div>;
};

export default AboutDialog;
