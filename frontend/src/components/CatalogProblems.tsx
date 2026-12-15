import { useState } from 'react';
import { copyText } from '../highlight';
import { useI18n } from '../i18n';
import type { CatalogProblem } from '../types';
import Icon from './Icon';

type CatalogProblemsProps = {
  problems: CatalogProblem[];
};

/**
 * Shows catalog files the server skipped because they could not be read or parsed: the path
 * relative to the documentation folder, the error and a button that copies the path. The rest
 * of the catalog keeps working.
 * @param props Skipped catalog files.
 * @returns The notice, or nothing when every file was read.
 */
const CatalogProblems = ({ problems }: CatalogProblemsProps) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState('');
  if (problems.length === 0) return null;

  /**
   * Copies a file path and marks its button for a moment.
   * @param path Path to copy.
   * @returns void
   */
  const copyPath = (path: string): void => {
    copyText(path).then(() => {
      setCopied(path);
      window.setTimeout(() => setCopied((value) => value === path ? '' : value), 1500);
    }, () => setCopied(''));
  };

  return <section className="catalog-problems" role="alert">
    <div className="catalog-problems-head">
      <Icon name="alert" size={18} />
      <strong>{t('problems.title', { count: problems.length })}</strong>
      <span className="catalog-problems-hint">{t('problems.hint')}</span>
      <button type="button" className="catalog-problems-toggle" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        {t(expanded ? 'problems.hide' : 'problems.show')}
      </button>
    </div>
    {expanded && <ul className="catalog-problems-list">
      {problems.map((problem) => <li key={`${problem.path}-${problem.message}`}>
        <div className="catalog-problem-path">
          <code>{problem.path}</code>
          <button type="button" className="icon-button" onClick={() => copyPath(problem.path)} title={t('problems.copy')} aria-label={t('problems.copy')}>
            <Icon name={copied === problem.path ? 'check' : 'copy'} size={14} />
          </button>
        </div>
        <span className="catalog-problem-message">{problem.message}</span>
      </li>)}
    </ul>}
  </section>;
};

export default CatalogProblems;
