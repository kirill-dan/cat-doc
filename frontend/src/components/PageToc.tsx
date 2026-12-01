import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';

export type TocItem = { id: string; text: string; level: number };

/**
 * Renders the "On this page" outline of the current document and highlights the section that is
 * visible on the screen.
 * @param props Headings of the current document.
 * @returns Outline navigation or nothing when the page has too few headings.
 */
const PageToc = ({ items }: { items: TocItem[] }) => {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState('');

  useEffect(() => {
    setActiveId(items[0]?.id ?? '');
    const elements = items.map((item) => document.getElementById(item.id)).filter((element): element is HTMLElement => Boolean(element));
    if (elements.length === 0) return;
    /**
     * Marks the last heading above the upper third of the viewport as active.
     * @returns void
     */
    const update = (): void => {
      const limit = window.innerHeight * 0.3;
      let current = elements[0].id;
      for (const element of elements) {
        if (element.getBoundingClientRect().top <= limit) current = element.id;
        else break;
      }
      setActiveId(current);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [items]);

  if (items.length < 2) return null;
  return <nav className="page-toc" aria-label={t('toc.title')}>
    <div className="page-toc-title">{t('toc.title')}</div>
    <ul>
      {items.map((item) => <li key={item.id} className={`level-${item.level} ${item.id === activeId ? 'active' : ''}`}>
        <a href={`#${item.id}`}>{item.text}</a>
      </li>)}
    </ul>
  </nav>;
};

export default PageToc;
