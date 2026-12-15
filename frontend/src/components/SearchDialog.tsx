import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { entityLabel, parentResource, resourceTitle, specString } from '../catalog';
import { useI18n } from '../i18n';
import type { Entity, SearchResult } from '../types';
import Icon from './Icon';

type SearchDialogProps = {
  open: boolean;
  entities: Entity[];
  currentSystem: Entity | undefined;
  onClose: () => void;
  onOpenResult: (result: SearchResult) => void;
};

/**
 * Escapes a string for use inside a regular expression.
 * @param value Raw text.
 * @returns Escaped text.
 */
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Wraps query words in a text with mark elements.
 * @param text Text to highlight.
 * @param tokens Lowercase query words.
 * @returns Text nodes with highlighted matches.
 */
const highlight = (text: string, tokens: string[]): ReactNode => {
  if (!text || tokens.length === 0) return text;
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  return text.split(pattern).map((part, index) => index % 2 === 1 ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>);
};

/**
 * Renders the documentation search dialog with keyboard navigation, system scope and
 * highlighted matches.
 * @param props Dialog state, catalog data and callbacks.
 * @returns The search dialog or nothing when closed.
 */
const SearchDialog = ({ open, entities, currentSystem, onClose, onOpenResult }: SearchDialogProps) => {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState('');
  const [scope, setScope] = useState<'system' | 'all'>('system');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const entityByRef = useMemo(() => new Map(entities.map((entity) => [entity.ref, entity])), [entities]);
  const tokens = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const systemName = currentSystem?.metadata.name.toLowerCase() ?? '';
  const effectiveScope = systemName ? scope : 'all';
  const systemParam = effectiveScope === 'system' ? systemName : '';

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.select(), 0);
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      // The server filters by system before it limits the number of results.
      const systemQuery = systemParam ? `&system=${encodeURIComponent(systemParam)}` : '';
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}${systemQuery}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error(await response.text());
          return response.json() as Promise<SearchResult[]>;
        })
        .then((value) => { setResults(value); setFailed(''); setActiveIndex(0); })
        .catch((reason: Error) => { if (reason.name !== 'AbortError') setFailed(reason.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, systemParam]);

  const visible = results.filter((result) => entityByRef.has(result.entityRef));
  const entityResults = visible.filter((result) => result.type === 'entity');
  const documentResults = visible.filter((result) => result.type === 'document');
  const ordered = [...entityResults, ...documentResults];

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  /**
   * Handles keyboard navigation inside the dialog.
   * @param event Keyboard event.
   * @returns void
   */
  const handleKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(ordered.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter' && ordered[activeIndex]) {
      event.preventDefault();
      onOpenResult(ordered[activeIndex]);
    }
  };

  /**
   * Renders one search result row.
   * @param result Search result.
   * @param index Position in the keyboard navigation order.
   * @returns Result button.
   */
  const renderResult = (result: SearchResult, index: number) => {
    const entity = entityByRef.get(result.entityRef);
    const isEntity = result.type === 'entity';
    const type = entity ? specString(entity, 'type') : '';
    const parent = entity ? parentResource(entity, entities) : undefined;
    return <button
      key={`${result.type}-${result.entityRef}-${result.path ?? ''}`}
      data-index={index}
      className={`search-hit ${index === activeIndex ? 'active' : ''}`}
      onMouseMove={() => setActiveIndex(index)}
      onClick={() => onOpenResult(result)}
    >
      <span className={`search-hit-icon ${entity ? `kind-${entity.kind.toLowerCase()}` : ''}`}><Icon name={isEntity ? 'box' : 'doc'} /></span>
      <span className="search-hit-body">
        <span className="search-hit-title">{highlight(result.title, tokens)}</span>
        <span className="search-hit-location">
          {entity && <span className={`kind-badge kind-${entity.kind.toLowerCase()}`}>{entity.kind}</span>}
          {type && <span className="search-hit-type">{type}</span>}
          {parent && <span className="search-hit-parent">{resourceTitle(parent)}</span>}
          <span className="search-hit-name">{isEntity ? entity?.metadata.name ?? '' : entity ? entityLabel(entity) : ''}</span>
          {entity?.system && <span className="search-hit-system">{entity.system}</span>}
        </span>
        {result.heading && <span className="search-hit-heading"><span aria-hidden="true">#</span>{highlight(result.heading, tokens)}</span>}
        {result.snippet && <span className="search-hit-snippet">{highlight(result.snippet, tokens)}</span>}
      </span>
      <Icon name="chevron" size={14} className="search-hit-arrow" />
    </button>;
  };

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="search-dialog" role="dialog" aria-modal="true" aria-label={t('search.label')} onKeyDown={handleKeyDown}>
      <div className="search-input-row">
        <Icon name="search" size={18} />
        <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.query')} />
        {query && <button type="button" className="search-clear" onClick={() => { setQuery(''); inputRef.current?.focus(); }} title={t('search.clear')} aria-label={t('search.clear')}><Icon name="close" size={16} /></button>}
        {loading && <span className="spinner" aria-label={t('search.searching')} />}
        <kbd>Esc</kbd>
      </div>
      {currentSystem && <div className="search-scope" role="radiogroup" aria-label={t('search.scope')}>
        <button role="radio" aria-checked={scope === 'system'} className={scope === 'system' ? 'active' : ''} onClick={() => setScope('system')} title={t('search.scopeHint')}>{entityLabel(currentSystem)}</button>
        <button role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>{t('search.everywhere')}</button>
      </div>}
      <div className="search-results" ref={listRef}>
        {!query.trim() && <div className="search-hint">
          <p>{t('search.hint')}</p>
        </div>}
        {failed && <div className="search-hint error">{t('search.error', { error: failed })}</div>}
        {query.trim() && !loading && !failed && ordered.length === 0 && <div className="search-hint">{t('search.none')}{effectiveScope === 'system' ? t('search.tryEverywhere') : ''}</div>}
        {entityResults.length > 0 && <div className="search-section-title">{t('search.entities')}</div>}
        {entityResults.map((result, index) => renderResult(result, index))}
        {documentResults.length > 0 && <div className="search-section-title">{t('search.documents')}</div>}
        {documentResults.map((result, index) => renderResult(result, entityResults.length + index))}
      </div>
      <div className="search-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> {t('search.keysSelect')}</span>
        <span><kbd>Enter</kbd> {t('search.keysOpen')}</span>
        <span><kbd>Esc</kbd> {t('search.keysClose')}</span>
        {query.trim() && !loading && ordered.length > 0 && <span className="search-count">{t('search.count', { count: ordered.length })}</span>}
      </div>
    </div>
  </div>;
};

export default SearchDialog;
