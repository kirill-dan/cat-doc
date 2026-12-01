import type { NavNode } from '../types';
import { useI18n } from '../i18n';
import Icon from './Icon';

type DocNavProps = {
  nav: NavNode[] | null;
  activePath: string;
  collapsed: boolean;
  message: string;
  onToggle: () => void;
  onSelect: (path: string) => void;
};

/**
 * Checks whether a navigation branch contains the active page.
 * @param node Navigation node.
 * @param activePath Active page path relative to the docs directory.
 * @returns Whether the branch contains the page.
 */
const containsPath = (node: NavNode, activePath: string): boolean => node.path === activePath
  || (node.children ?? []).some((child) => containsPath(child, activePath));

/**
 * Renders the compact, collapsible list of documents of the selected entity.
 * @param props Navigation tree, active page, collapsed state and callbacks.
 * @returns Documentation navigation.
 */
const DocNav = ({ nav, activePath, collapsed, message, onToggle, onSelect }: DocNavProps) => {
  const { t } = useI18n();
  /**
   * Renders navigation nodes recursively.
   * @param nodes Navigation nodes.
   * @returns Navigation items.
   */
  const renderNodes = (nodes: NavNode[]) => nodes.map((node, index) => node.path
    ? <button
      key={`${node.path}-${index}`}
      className={`doc-nav-item ${activePath === node.path ? 'active' : ''}`}
      onClick={() => onSelect(node.path ?? '')}
      title={node.title}
      aria-current={activePath === node.path ? 'page' : undefined}
    >{node.title}</button>
    : <details key={`${node.title}-${index}`} open={containsPath(node, activePath) || undefined} className="doc-nav-group">
      <summary><Icon name="chevron" size={12} className="chevron" />{node.title}</summary>
      <div className="doc-nav-children">{renderNodes(node.children ?? [])}</div>
    </details>);

  /**
   * Counts pages in a navigation tree.
   * @param nodes Navigation nodes.
   * @returns Number of pages.
   */
  const pageCount = (nodes: NavNode[]): number => nodes.reduce((total, node) => total + (node.path ? 1 : 0) + pageCount(node.children ?? []), 0);

  if (collapsed) {
    return <nav className="doc-nav collapsed" aria-label={t('docnav.label')}>
      <button className="doc-nav-toggle" onClick={onToggle} title={t('docnav.show')} aria-label={t('docnav.show')} aria-expanded="false">
        <Icon name="panel" />
        {nav && <span className="doc-nav-count">{pageCount(nav)}</span>}
      </button>
    </nav>;
  }

  return <nav className="doc-nav" aria-label={t('docnav.label')}>
    <div className="doc-nav-header">
      <span>{t('docnav.title')}{nav ? <span className="count">{pageCount(nav)}</span> : null}</span>
      <button className="icon-button small" onClick={onToggle} title={t('docnav.hide')} aria-label={t('docnav.hide')} aria-expanded="true"><Icon name="panel" size={14} /></button>
    </div>
    <div className="doc-nav-list">
      {nav ? renderNodes(nav) : <div className="doc-nav-empty">{message}</div>}
    </div>
  </nav>;
};

export default DocNav;
