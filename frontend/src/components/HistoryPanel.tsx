import { useEffect, useState } from 'react';
import { formatDate, useI18n } from '../i18n';
import type { Commit, HistoryResponse } from '../types';
import type { DiffRequest } from './DiffView';
import Icon from './Icon';

type HistoryPanelProps = {
  open: boolean;
  path: string;
  activeRevision: string;
  onClose: () => void;
  onOpenRevision: (hash: string) => void;
  onCompare: (request: DiffRequest) => void;
};

/**
 * Renders the side panel with the versions of a document. For every version the panel shows what
 * the commit changed; a version can also be opened, compared with the current state, or two
 * selected versions can be compared with each other.
 * @param props Panel state, document path and callbacks.
 * @returns History panel or nothing when closed.
 */
const HistoryPanel = ({ open, path, activeRevision, onClose, onOpenRevision, onCompare }: HistoryPanelProps) => {
  const { language, t } = useI18n();
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setData(null);
    setError('');
    setSelected([]);
    const controller = new AbortController();
    fetch(`/api/history?path=${encodeURIComponent(path)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
        return response.json() as Promise<HistoryResponse>;
      })
      .then(setData)
      .catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message); });
    return () => controller.abort();
  }, [open, path]);

  useEffect(() => {
    if (!open) return;
    /**
     * Closes the panel on Escape.
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;
  const commits = data?.commits ?? [];

  /**
   * Selects or clears a version for comparison; at most two versions stay selected.
   * @param hash Commit hash.
   * @returns void
   */
  const toggle = (hash: string): void => setSelected((current) => current.includes(hash)
    ? current.filter((value) => value !== hash)
    : [...current, hash].slice(-2));

  /**
   * Compares the two selected versions, from the older to the newer one.
   * @returns void
   */
  const compareSelected = (): void => {
    const picked = commits.filter((commit) => selected.includes(commit.hash));
    if (picked.length === 2) onCompare({ kind: 'range', from: picked[1], to: picked[0] });
  };

  return <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="history-panel" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <header className="history-head">
        <div>
          <h2 id="history-title">{t('history.title')}</h2>
          {data?.files && data.files.length > 1 && <p>{t('history.tracked', { count: data.files.length })}</p>}
        </div>
        <button className="icon-button" onClick={onClose} aria-label={t('history.close')} title={t('history.close')}><Icon name="close" /></button>
      </header>
      <div className="history-body">
        {error && <div className="notice">{t('history.error', { error })}</div>}
        {!data && !error && <div className="loading-block">{t('history.loading')}</div>}
        {data && !data.available && <p className="muted">{t('history.unavailable')}</p>}
        {data?.available && <>
          <button className={`history-item current ${activeRevision ? '' : 'active'}`} onClick={() => onOpenRevision('')}>
            <span className="history-item-main">
              <strong>{t('history.current')}</strong>
              {data.dirty && <span className="dirty-badge">{t('history.uncommitted')}</span>}
            </span>
          </button>
          {commits.length === 0 && <p className="muted">{t('history.empty')}</p>}
          <ol className="history-list">
            {commits.map((commit, index) => <li key={commit.hash} className={`history-item ${activeRevision === commit.hash ? 'active' : ''} ${selected.includes(commit.hash) ? 'selected' : ''}`}>
              <label className="history-check" title={t('history.selectHint')}>
                <input type="checkbox" checked={selected.includes(commit.hash)} onChange={() => toggle(commit.hash)} />
              </label>
              <div className="history-item-main">
                <strong className="history-subject">{commit.subject}</strong>
                <span className="history-meta">{formatDate(commit.date, language)} · {commit.author} · <code>{commit.short}</code></span>
                <span className="history-actions">
                  <button className="primary" onClick={() => onCompare({ kind: 'commit', commit })}>{t('history.changes')}</button>
                  <button onClick={() => onOpenRevision(commit.hash)}>{t('history.view')}</button>
                  {(index > 0 || data.dirty) && <button onClick={() => onCompare({ kind: 'range', from: commit, to: null })}>{t('history.compareCurrent')}</button>}
                </span>
              </div>
            </li>)}
          </ol>
        </>}
      </div>
      {data?.available && commits.length > 1 && <footer className="history-foot">
        <span>{t('history.selectHint')}</span>
        <button className="button" disabled={selected.length !== 2} onClick={compareSelected}>{t('history.compareSelected')}</button>
      </footer>}
    </aside>
  </div>;
};

export default HistoryPanel;
