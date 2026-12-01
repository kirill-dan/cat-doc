import { Fragment, useEffect, useMemo, useState } from 'react';
import { formatDate, useI18n } from '../i18n';
import type { Commit } from '../types';
import Icon from './Icon';

type DiffLine = { kind: 'add' | 'del' | 'ctx'; oldNo?: number; newNo?: number; text: string };
type DiffHunk = { header: string; lines: DiffLine[] };
type DiffFile = { path: string; hunks: DiffHunk[]; added: number; removed: number };
type SplitRow = { left?: DiffLine; right?: DiffLine };

/**
 * Parses the unified diff produced by git into files, hunks and lines.
 * @param text Unified diff.
 * @returns Parsed files.
 */
const parseDiff = (text: string): DiffFile[] => {
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let hunk: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const match = / b\/(.+)$/.exec(line);
      file = { path: match?.[1] ?? line.slice(11), hunks: [], added: 0, removed: 0 };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;
    const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (hunkMatch) {
      oldNo = Number(hunkMatch[1]);
      newNo = Number(hunkMatch[2]);
      hunk = { header: hunkMatch[3].trim(), lines: [] };
      file.hunks.push(hunk);
      continue;
    }
    if (!hunk) continue;
    if (line.startsWith('+')) {
      hunk.lines.push({ kind: 'add', newNo: newNo++, text: line.slice(1) });
      file.added += 1;
    } else if (line.startsWith('-')) {
      hunk.lines.push({ kind: 'del', oldNo: oldNo++, text: line.slice(1) });
      file.removed += 1;
    } else if (line.startsWith(' ')) {
      hunk.lines.push({ kind: 'ctx', oldNo: oldNo++, newNo: newNo++, text: line.slice(1) });
    }
  }
  return files;
};

/**
 * Pairs removed and added lines of a hunk for the side by side view.
 * @param lines Hunk lines.
 * @returns Rows with the old line on the left and the new line on the right.
 */
const splitRows = (lines: DiffLine[]): SplitRow[] => {
  const rows: SplitRow[] = [];
  let removed: DiffLine[] = [];
  let added: DiffLine[] = [];
  /**
   * Moves the collected removed and added lines into paired rows.
   * @returns void
   */
  const flush = (): void => {
    for (let index = 0; index < Math.max(removed.length, added.length); index += 1) rows.push({ left: removed[index], right: added[index] });
    removed = [];
    added = [];
  };
  for (const line of lines) {
    if (line.kind === 'del') removed.push(line);
    else if (line.kind === 'add') added.push(line);
    else {
      flush();
      rows.push({ left: line, right: line });
    }
  }
  flush();
  return rows;
};

/** What to compare: the changes of one commit, or two versions (to = null is the current state). */
export type DiffRequest = { kind: 'commit'; commit: Commit } | { kind: 'range'; from: Commit; to: Commit | null };

type DiffViewProps = { path: string; request: DiffRequest; onClose: () => void };

/**
 * Renders the changes of a commit or the comparison of two document versions as in git: added
 * lines in green, removed lines in red, unified or side by side.
 * @param props Document path, diff request and close callback.
 * @returns Diff dialog.
 */
const DiffView = ({ path, request, onClose }: DiffViewProps) => {
  const { language, t } = useI18n();
  const [diff, setDiff] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'unified' | 'split'>('unified');
  const files = useMemo(() => diff ? parseDiff(diff) : [], [diff]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(request.kind === 'commit'
      ? { path, commit: request.commit.hash }
      : { path, from: request.from.hash, ...(request.to ? { to: request.to.hash } : {}) });
    fetch(`/api/diff?${query.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
        return response.json() as Promise<{ diff: string }>;
      })
      .then((value) => setDiff(value.diff))
      .catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message); });
    return () => controller.abort();
  }, [path, request]);

  useEffect(() => {
    /**
     * Closes the dialog on Escape.
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  /**
   * Describes a version for the dialog header.
   * @param commit Version or null for the current state.
   * @returns Version label.
   */
  const versionLabel = (commit: Commit | null): string => commit ? `${commit.short} · ${formatDate(commit.date, language)}` : t('diff.current');

  return <div className="diff-overlay" role="dialog" aria-modal="true" aria-label={t('diff.title')}>
    <header className="diff-head">
      <div className="diff-title">
        <h2>{request.kind === 'commit' ? t('diff.commitTitle') : t('diff.title')}</h2>
        {request.kind === 'commit'
          ? <span className="diff-range"><code>{versionLabel(request.commit)}</code><span className="diff-subject">{request.commit.subject} · {request.commit.author}</span></span>
          : <span className="diff-range"><code>{versionLabel(request.from)}</code><Icon name="chevron" size={14} /><code>{versionLabel(request.to)}</code></span>}
      </div>
      <div className="diff-tools">
        <div className="segmented" role="radiogroup" aria-label={t('diff.title')}>
          <button role="radio" aria-checked={mode === 'unified'} className={mode === 'unified' ? 'active' : ''} onClick={() => setMode('unified')}>{t('diff.unified')}</button>
          <button role="radio" aria-checked={mode === 'split'} className={mode === 'split' ? 'active' : ''} onClick={() => setMode('split')}>{t('diff.split')}</button>
        </div>
        <button className="icon-button" onClick={onClose} aria-label={t('history.close')} title={t('history.close')}><Icon name="close" /></button>
      </div>
    </header>
    <div className="diff-body">
      {error && <div className="notice">{t('diff.error', { error })}</div>}
      {diff === null && !error && <div className="loading-block">{t('diff.loading')}</div>}
      {diff !== null && files.length === 0 && <div className="empty-state"><Icon name="check" size={28} /><h2>{request.kind === 'commit' ? t('diff.noCommitChanges') : request.to ? t('diff.none') : t('diff.sameAsCurrent')}</h2></div>}
      {files.map((file) => <section key={file.path} className="diff-file">
        <header className="diff-file-head">
          <Icon name="doc" size={14} />
          <span className="diff-file-path">{file.path}</span>
          <span className="diff-stats"><b className="plus">+{file.added}</b> <b className="minus">-{file.removed}</b></span>
        </header>
        <div className={`diff-lines ${mode}`}>
          {file.hunks.map((hunk, hunkIndex) => <Fragment key={hunkIndex}>
            {hunkIndex > 0 && <div className="diff-gap" aria-hidden="true">···</div>}
            {mode === 'unified'
              ? hunk.lines.map((line, index) => <div key={index} className={`diff-text ${line.kind}`}>{line.text || '\u00a0'}</div>)
              : splitRows(hunk.lines).map((row, index) => <div key={index} className="diff-pair">
                <div className={`diff-text ${row.left ? row.left.kind : 'empty'}`}>{row.left ? row.left.text || '\u00a0' : ''}</div>
                <div className={`diff-text ${row.right ? row.right.kind : 'empty'}`}>{row.right ? row.right.text || '\u00a0' : ''}</div>
              </div>)}
          </Fragment>)}
        </div>
      </section>)}
    </div>
  </div>;
};

export default DiffView;
