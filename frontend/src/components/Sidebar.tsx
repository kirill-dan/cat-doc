import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { buildCatalogTree, treeAncestors, type TreeNode } from '../catalog';
import { useI18n } from '../i18n';
import type { Entity } from '../types';
import Icon from './Icon';

type SidebarProps = {
  entities: Entity[];
  selectedEntityRef: string;
  open: boolean;
  collapsed: boolean;
  width: number | null;
  onSelectEntity: (entity: Entity) => void;
  onHome: () => void;
  onClose: () => void;
  onResize: (width: number) => void;
  onResetWidth: () => void;
};

const storageKey = 'catdoc.menuTree';

const minWidth = 224;
const maxWidth = 640;
const keyboardStep = 16;

const kindBadges: Record<string, string> = { Component: 'C', Resource: 'R', API: 'API', System: 'S', Domain: 'D', Group: 'G', User: 'U' };

/**
 * Loads the saved expanded state of tree nodes.
 * @returns Map of node keys to their expanded state.
 */
const loadTreeState = (): Record<string, boolean> => {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
};

/**
 * Limits a sidebar width to the allowed range: at least 224px and at most 640px or half of the
 * window, whichever is smaller.
 * @param value Requested width in pixels.
 * @returns Width in pixels within the allowed range.
 */
const clampWidth = (value: number): number => Math.round(Math.min(Math.max(value, minWidth), Math.max(minWidth, Math.min(maxWidth, window.innerWidth / 2))));

/**
 * Keeps tree nodes that match a query or contain matching nodes.
 * @param nodes Tree nodes.
 * @param query Lowercase query.
 * @returns Filtered tree.
 */
const filterTree = (nodes: TreeNode[], query: string): TreeNode[] => nodes.flatMap((node) => {
  const text = `${node.title} ${node.entity?.metadata.name ?? ''} ${node.entity?.metadata.description ?? ''}`.toLowerCase();
  if (node.entity && text.includes(query)) return [node];
  const children = filterTree(node.children, query);
  return children.length > 0 ? [{ ...node, children }] : [];
});

/**
 * Renders the catalog tree: domains, systems, categories and entities.
 * On wide screens the sidebar can be hidden completely, so that the content takes the full width,
 * and its width can be changed by dragging the right edge.
 * @param props Catalog data, selection, open, hidden state and width, and callbacks.
 * @returns The sidebar navigation.
 */
const Sidebar = ({ entities, selectedEntityRef, open, collapsed, width, onSelectEntity, onHome, onClose, onResize, onResetWidth }: SidebarProps) => {
  const { t } = useI18n();
  const [treeState, setTreeState] = useState<Record<string, boolean>>(loadTreeState);
  const [filter, setFilter] = useState('');
  const [clickedKey, setClickedKey] = useState('');
  const navRef = useRef<HTMLElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null);
  const pendingReveal = useRef(false);
  const tree = useMemo(() => buildCatalogTree(entities, t), [entities, t]);
  const query = filter.trim().toLowerCase();
  const visibleTree = useMemo(() => query ? filterTree(tree, query) : tree, [tree, query]);
  // The path to the previous selection decides where an entity that appears in several places is
  // shown after a navigation that did not come from the menu.
  const previousPath = useRef<string[]>([]);
  const ancestorPath = useMemo(() => treeAncestors(tree, selectedEntityRef, clickedKey, previousPath.current), [tree, selectedEntityRef, clickedKey]);
  const ancestors = useMemo(() => new Set(ancestorPath), [ancestorPath]);
  const activeKey = ancestorPath[ancestorPath.length - 1] ?? '';

  useEffect(() => {
    if (ancestorPath.length > 0) previousPath.current = ancestorPath;
  }, [ancestorPath]);

  useEffect(() => {
    if (ancestors.size === 0) return;
    // Branches opened on the way to a selected entity stay open after the selection moves on, so
    // rows above the selection do not shift. Only the reader collapses them.
    setTreeState((state) => {
      const closed = [...ancestors].filter((key) => state[key] !== true);
      if (closed.length === 0) return state;
      const next = { ...state };
      closed.forEach((key) => { next[key] = true; });
      return next;
    });
  }, [ancestors]);

  useEffect(() => {
    pendingReveal.current = Boolean(activeKey);
  }, [activeKey]);

  useEffect(() => {
    if (!pendingReveal.current) return;
    /**
     * Scrolls the menu, and only the menu, so that the selected entity is visible after a
     * navigation. A row that is already visible stays where it is; a hidden row is moved to the
     * middle of the menu. Manual expanding or collapsing does not scroll the menu.
     * @returns void
     */
    const reveal = (): void => {
      const nav = navRef.current;
      const row = nav?.querySelector<HTMLElement>('.tree-row.active');
      if (!nav || !row) return;
      pendingReveal.current = false;
      const navRect = nav.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      if (rowRect.top >= navRect.top && rowRect.bottom <= navRect.bottom) return;
      nav.scrollTo({ top: nav.scrollTop + rowRect.top - navRect.top - nav.clientHeight / 2 + rowRect.height / 2, behavior: 'smooth' });
    };
    const frame = window.requestAnimationFrame(reveal);
    return () => window.cancelAnimationFrame(frame);
  }, [activeKey, treeState]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(treeState));
    } catch {
      // The tree state is a convenience and can stay in memory only.
    }
  }, [treeState]);

  /**
   * Starts dragging the right edge of the sidebar.
   * @param event Pointer event on the resize handle.
   * @returns void
   */
  const startResize = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || !asideRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startWidth = asideRef.current.getBoundingClientRect().width;
    drag.current = { startX: event.clientX, startWidth, width: startWidth };
    document.body.classList.add('sidebar-resizing');
  };

  /**
   * Changes the sidebar width while the edge is dragged. The width goes straight to the CSS
   * variable, so that the application does not re-render on every pointer move.
   * @param event Pointer move event.
   * @returns void
   */
  const moveResize = (event: PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return;
    drag.current.width = clampWidth(drag.current.startWidth + event.clientX - drag.current.startX);
    document.documentElement.style.setProperty('--sidebar-w', `${drag.current.width}px`);
  };

  /**
   * Finishes dragging and saves the new width when the edge was moved.
   * @param event Pointer up or cancel event.
   * @returns void
   */
  const endResize = (event: PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    document.body.classList.remove('sidebar-resizing');
    const { startWidth, width: finalWidth } = drag.current;
    drag.current = null;
    // A click without movement keeps the default width instead of saving it.
    if (finalWidth !== startWidth) onResize(finalWidth);
  };

  /**
   * Changes the sidebar width with the left and right arrow keys.
   * @param event Keyboard event on the resize handle.
   * @returns void
   */
  const resizeWithKeyboard = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = asideRef.current?.getBoundingClientRect().width ?? width ?? minWidth;
    onResize(clampWidth(current + (event.key === 'ArrowRight' ? keyboardStep : -keyboardStep)));
  };

  /**
   * Returns whether a node is expanded: nodes on the way to the selected entity and top-level
   * nodes are expanded unless the user collapsed them.
   * @param node Tree node.
   * @param depth Node depth.
   * @returns Expanded state.
   */
  const isOpen = (node: TreeNode, depth: number): boolean => {
    if (query) return true;
    return treeState[node.key] ?? (ancestors.has(node.key) || depth === 0);
  };

  /**
   * Toggles a node and saves the state.
   * @param node Tree node.
   * @param depth Node depth.
   * @returns void
   */
  const toggle = (node: TreeNode, depth: number): void => setTreeState((state) => ({ ...state, [node.key]: !isOpen(node, depth) }));

  /**
   * Removes the saved collapsed state of a node, so that a click on the entity name expands the
   * node again even when the entity is already selected and the selection does not change.
   * @param node Tree node.
   * @returns void
   */
  const expand = (node: TreeNode): void => setTreeState((state) => {
    if (state[node.key] !== false) return state;
    const next = { ...state };
    delete next[node.key];
    return next;
  });

  /**
   * Renders a tree node and its expanded children.
   * @param node Tree node.
   * @param depth Node depth.
   * @returns Node markup.
   */
  const renderNode = (node: TreeNode, depth: number) => {
    const expandable = node.children.length > 0;
    const expanded = expandable && isOpen(node, depth);
    const entity = node.entity;
    const active = node.key === activeKey;
    const sameEntity = !active && entity?.ref === selectedEntityRef;
    return <div className={`tree-node depth-${Math.min(depth, 4)} ${entity ? '' : 'is-group'}`} key={node.key} role="treeitem" aria-expanded={expandable ? expanded : undefined}>
      <div className={`tree-row ${active ? 'active' : ''} ${sameEntity ? 'same-entity' : ''}`}>
        {expandable
          ? <button className="tree-toggle" onClick={() => toggle(node, depth)} aria-label={expanded ? t('sidebar.collapse') : t('sidebar.expand')}><Icon name="chevron" size={13} className={`chevron ${expanded ? 'open' : ''}`} /></button>
          : <span className="tree-toggle-spacer" />}
        {entity
          ? <button
            className="tree-label"
            onClick={() => { setClickedKey(node.key); if (expandable) expand(node); onSelectEntity(entity); }}
            title={`${entity.kind}: ${entity.metadata.name}${entity.metadata.description ? `\n${entity.metadata.description}` : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className={`kind-badge kind-${entity.kind.toLowerCase()}`}>{kindBadges[entity.kind] ?? entity.kind.slice(0, 1)}</span>
            <span className="tree-text">{node.title}</span>
            {expandable && <span className="count">{node.count}</span>}
          </button>
          : <button className="tree-label group" onClick={() => toggle(node, depth)}>
            <span className="tree-text">{node.title}</span>
            <span className="count">{node.count}</span>
          </button>}
      </div>
      {expanded && <div className="tree-children" role="group">{node.children.map((child) => renderNode(child, depth + 1))}</div>}
    </div>;
  };

  return <>
    <div className={`sidebar-backdrop ${open ? 'visible' : ''}`} onClick={onClose} />
    <aside ref={asideRef} className={`sidebar ${open ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`} aria-label={t('sidebar.label')}>
      <div className="sidebar-top">
        <button className={`sidebar-home ${selectedEntityRef ? '' : 'active'}`} onClick={onHome}><Icon name="graph" size={15} />{t('sidebar.overview')}</button>
        <div className="filter-field">
          <Icon name="search" size={14} />
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('sidebar.filter')} aria-label={t('sidebar.filter')} />
          {filter && <button onClick={() => setFilter('')} aria-label={t('sidebar.clearFilter')}><Icon name="close" size={12} /></button>}
        </div>
      </div>
      <nav ref={navRef} className="sidebar-nav" role="tree" aria-label={t('sidebar.tree')}>
        {visibleTree.map((node) => renderNode(node, 0))}
        {visibleTree.length === 0 && <div className="sidebar-empty">{t('sidebar.empty')}</div>}
      </nav>
      <div
        className="sidebar-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('sidebar.resize')}
        aria-valuenow={width ?? undefined}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        title={t('sidebar.resize')}
        tabIndex={0}
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={onResetWidth}
        onKeyDown={resizeWithKeyboard}
      >
        <span className="sidebar-grip"><Icon name="grip" size={12} /></span>
      </div>
    </aside>
  </>;
};

export default Sidebar;
