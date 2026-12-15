import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AboutDialog from './components/AboutDialog';
import CatalogProblems from './components/CatalogProblems';
import DefinitionView from './components/DefinitionView';
import DiffView, { type DiffRequest } from './components/DiffView';
import DocNav from './components/DocNav';
import { ContentsView, contentGroups, HomeView, OwnedView } from './components/EntityCards';
import EntityProperties from './components/EntityProperties';
import Header from './components/Header';
import HistoryPanel from './components/HistoryPanel';
import Icon from './components/Icon';
import ImageViewer, { type ViewerSource } from './components/ImageViewer';
import LoadBoundary, { useRetryableLazy } from './components/LoadBoundary';
import MarkdownArticle from './components/MarkdownArticle';
import PageToc, { type TocItem } from './components/PageToc';
import SearchDialog from './components/SearchDialog';
import Sidebar from './components/Sidebar';
import Tooltip from './components/Tooltip';
import { domainOf, entityLabel, groupSize, flattenNav, ownedEntities, pathSegments, siteDocumentPath, stripProjectTag, systemOf } from './catalog';
import { formatDate, formatRelative, useI18n, type TranslationKey } from './i18n';
import { entityUrl, pageSlug, routeFromPath, routeToPath, type RouteTab } from './routes';
import { useSettings } from './settings';
import type { CatalogProblem, CatalogResponse, Entity, NavNode, Page, SearchResult, Site } from './types';

/**
 * Loads the relation graph module.
 * @returns The graph module.
 */
const loadEntityGraph = () => import('./EntityGraph');

// How often an open page checks the catalog for new or changed entities. The server answers
// 304 when nothing changed, so a check costs one short request.
const catalogRefreshInterval = 15000;

const tabTitles: Record<RouteTab, TranslationKey> = {
  docs: 'tab.docs',
  contents: 'tab.contents',
  definition: 'tab.definition',
  relations: 'tab.relations',
  owned: 'tab.owned',
};

/**
 * Lists the tabs available for an entity in display order.
 * @param entity Catalog entity.
 * @param contentCount Number of entities on the "Contents" tab.
 * @param ownedCount Number of entities the entity owns.
 * @returns Available tabs.
 */
const availableTabs = (entity: Entity, contentCount: number, ownedCount: number): RouteTab[] => {
  const result: RouteTab[] = [];
  if (entity.docsDir) result.push('docs');
  if (entity.kind === 'API') result.push('definition');
  if (contentCount > 0) result.push('contents');
  if (ownedCount > 0) result.push('owned');
  result.push('relations');
  return result;
};

/**
 * Finds the titles of navigation sections that lead to a page.
 * @param nodes Navigation nodes.
 * @param path Page path relative to the docs directory.
 * @returns Section titles followed by the page title, or an empty list.
 */
const navTrail = (nodes: NavNode[], path: string): string[] => {
  for (const node of nodes) {
    if (node.path === path) return [node.title];
    const nested = navTrail(node.children ?? [], path);
    if (nested.length > 0) return [node.title, ...nested];
  }
  return [];
};

/**
 * Decodes a URL path and returns it unchanged when it is malformed.
 * @param value URL path.
 * @returns Decoded path.
 */
const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Checks whether the keyboard focus is inside an editable element.
 * @param target Event target.
 * @returns Whether the user is typing.
 */
const isTyping = (target: EventTarget | null): boolean => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// Must match the breakpoint in style.css where the sidebar turns into an overlay.
const narrowScreenQuery = '(max-width: 960px)';

/**
 * Tracks whether the screen is narrow enough for the sidebar to be shown as an overlay.
 * @returns Whether the screen is narrow.
 */
const useNarrowScreen = (): boolean => {
  const [narrow, setNarrow] = useState(() => window.matchMedia(narrowScreenQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(narrowScreenQuery);
    /**
     * Updates the state after the screen width crosses the breakpoint.
     * @param event Media query change event.
     * @returns void
     */
    const update = (event: MediaQueryListEvent): void => setNarrow(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return narrow;
};

/**
 * Renders the catalog, entity pages with documentation, contents, contracts and relations, and
 * search. The visible state is derived from the browser address.
 * @returns The Cat Doc application view.
 */
const App = () => {
  const settings = useSettings();
  const { language, t } = useI18n();
  const [entities, setEntities] = useState<Entity[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [problems, setProblems] = useState<CatalogProblem[]>([]);
  const [EntityGraph, retryEntityGraph] = useRetryableLazy(loadEntityGraph);
  const [site, setSite] = useState<Site | null>(null);
  const [siteFailed, setSiteFailed] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [pageError, setPageError] = useState('');
  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerSource | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [diffRequest, setDiffRequest] = useState<DiffRequest | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const narrowScreen = useNarrowScreen();

  const byRef = useMemo(() => new Map(entities.map((entity) => [entity.ref, entity])), [entities]);
  const route = useMemo(() => catalogLoaded ? routeFromPath(location.pathname, entities) : null, [catalogLoaded, location.pathname, entities]);
  const selectedEntity = route ? byRef.get(route.entityRef) ?? null : null;
  const contentCount = useMemo(() => selectedEntity ? contentGroups(selectedEntity, entities, t).reduce((total, group) => total + groupSize(group), 0) : 0, [selectedEntity, entities, t]);
  const ownedCount = useMemo(() => selectedEntity ? ownedEntities(selectedEntity, entities).length : 0, [selectedEntity, entities]);
  const tabs = useMemo(() => selectedEntity ? availableTabs(selectedEntity, contentCount, ownedCount) : [], [selectedEntity, contentCount, ownedCount]);
  const activeTab: RouteTab | null = selectedEntity ? (route?.tab && tabs.includes(route.tab) ? route.tab : tabs[0]) : null;
  const currentSystem = systemOf(selectedEntity, entities);
  const currentDomain = domainOf(selectedEntity, entities);
  const revision = new URLSearchParams(location.search).get('rev') ?? '';

  useEffect(() => {
    let controller: AbortController | null = null;
    let etag = '';
    let loaded = false;
    /**
     * Loads the catalog, or checks whether it changed since the last load. A failed check after
     * the first load keeps the catalog that is shown.
     * @returns void
     */
    const load = (): void => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      fetch('/api/catalog', { signal: current.signal, headers: etag ? { 'If-None-Match': etag } : {} })
        .then(async (response) => {
          if (response.status === 304) return null;
          if (!response.ok) throw new Error(await response.text());
          etag = response.headers.get('ETag') ?? '';
          return response.json() as Promise<CatalogResponse>;
        })
        .then((catalog) => {
          if (!catalog) return;
          loaded = true;
          setEntities(catalog.entities);
          setProblems(catalog.problems ?? []);
          setCatalogError('');
          setCatalogLoaded(true);
        })
        .catch((reason: Error) => { if (reason.name !== 'AbortError' && !loaded) setCatalogError(reason.message); });
    };
    /**
     * Checks the catalog when the browser tab becomes visible again.
     * @returns void
     */
    const loadWhenVisible = (): void => { if (document.visibilityState === 'visible') load(); };
    load();
    const timer = window.setInterval(loadWhenVisible, catalogRefreshInterval);
    document.addEventListener('visibilitychange', loadWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', loadWhenVisible);
      controller?.abort();
    };
  }, []);

  useEffect(() => {
    if (!route || !selectedEntity || !activeTab) return;
    const canonical = routeToPath({ ...route, tab: activeTab, document: activeTab === 'docs' ? route.document : '' }, entities);
    if (safeDecode(canonical) !== safeDecode(location.pathname)) void navigate(`${canonical}${location.search}${location.hash}`, { replace: true });
  }, [route, selectedEntity, activeTab, entities, location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0 });
    setSidebarOpen(false);
    setHistoryOpen(false);
    setDiffRequest(null);
  }, [location.pathname]);

  useEffect(() => {
    setSite(null);
    setSiteFailed(false);
    setPage(null);
    setTocItems([]);
    if (!selectedEntity?.docsDir) return;
    const controller = new AbortController();
    fetch(`/api/docs/tree?entity=${encodeURIComponent(selectedEntity.ref)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<Site>;
      })
      .then(setSite)
      .catch((reason: Error) => { if (reason.name !== 'AbortError') setSiteFailed(true); });
    return () => controller.abort();
  }, [selectedEntity?.ref]);

  const sitePages = useMemo(() => site ? flattenNav(site.nav).filter((node) => node.path) : [], [site]);
  const documentSlug = activeTab === 'docs' ? route?.document ?? '' : '';
  const activeNavPage = sitePages.find((node) => pageSlug(node.path ?? '') === documentSlug) ?? (documentSlug === '' ? sitePages[0] : undefined);
  const pageCandidates = useMemo(() => {
    if (!site || activeTab !== 'docs') return [];
    if (activeNavPage?.path) return [`${site.root}/${activeNavPage.path}`];
    return documentSlug ? [`${site.root}/${documentSlug}.md`, `${site.root}/${documentSlug}/index.md`] : [`${site.root}/index.md`];
  }, [site, activeTab, activeNavPage?.path, documentSlug]);
  const candidatesKey = `${pageCandidates.join('|')}@${revision}`;

  useEffect(() => {
    if (pageCandidates.length === 0) return;
    const controller = new AbortController();
    setPageError('');
    /**
     * Loads the first existing page from the candidate paths.
     * @returns Promise that resolves after loading.
     */
    const load = async (): Promise<void> => {
      for (const candidate of pageCandidates) {
        const response = await fetch(`/api/page/${pathSegments(candidate)}${revision ? `?rev=${encodeURIComponent(revision)}` : ''}`, { signal: controller.signal });
        if (response.ok) {
          setPage(await response.json() as Page);
          return;
        }
      }
      setPage(null);
      setTocItems([]);
      setPageError('notFound');
    };
    load().catch((reason: Error) => { if (reason.name !== 'AbortError') setPageError(reason.message); });
    return () => controller.abort();
  }, [candidatesKey]);

  useEffect(() => {
    /**
     * Opens the search dialog with Ctrl+K, Cmd+K or "/".
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === '/' && !isTyping(event.target) && !searchOpen) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [searchOpen]);

  /**
   * Opens the default tab of an entity.
   * @param entity Catalog entity.
   * @returns void
   */
  const openEntity = (entity: Entity): void => { void navigate(entityUrl(entity)); };

  /**
   * Opens a tab of the selected entity.
   * @param tab Tab to open.
   * @returns void
   */
  const openTab = (tab: RouteTab): void => {
    if (selectedEntity) void navigate(entityUrl(selectedEntity, tab, tab === 'docs' ? documentSlug : ''));
  };

  /**
   * Opens a document of the selected entity.
   * @param navPath Page path relative to the docs directory.
   * @returns void
   */
  const openDocument = (navPath: string): void => {
    if (selectedEntity) void navigate(entityUrl(selectedEntity, 'docs', pageSlug(navPath)));
  };

  /**
   * Opens a search result: an entity or a documentation page at the matching heading.
   * @param result Search result.
   * @returns void
   */
  const openSearchResult = (result: SearchResult): void => {
    setSearchOpen(false);
    const entity = byRef.get(result.entityRef);
    if (!entity) return;
    if (result.type === 'entity' || !result.document) {
      openEntity(entity);
      return;
    }
    void navigate(`${entityUrl(entity, 'docs', pageSlug(result.document))}${result.anchor ? `#${result.anchor}` : ''}`);
  };

  /**
   * Handles catalog links and relative Markdown links inside the rendered page.
   * @param event Link click event.
   * @param anchor Clicked link element.
   * @returns void
   */
  const handleLink = (event: MouseEvent, anchor: HTMLAnchorElement): void => {
    const href = anchor.getAttribute('href');
    if (!href || !page || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || anchor.target === '_blank') return;
    // Images, presentations and other files are served by the backend, not by the application router.
    if (anchor.dataset.attachment !== undefined) return;
    if (href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/api/')) return;
    const [pathPart, hash = ''] = href.split('#');
    if (href.startsWith('/')) {
      if (!routeFromPath(pathPart, entities)) return;
      event.preventDefault();
      void navigate(`${pathPart}${hash ? `#${hash}` : ''}`);
      return;
    }
    if (!selectedEntity || !site || !pathPart.toLowerCase().endsWith('.md')) return;
    const target = decodeURIComponent(new URL(pathPart, `http://catdoc.local/${page.path}`).pathname.replace(/^\//, ''));
    if (!target.startsWith(`${site.root}/`)) return;
    event.preventDefault();
    void navigate(`${entityUrl(selectedEntity, 'docs', pageSlug(siteDocumentPath(site.root, target)))}${hash ? `#${hash}` : ''}`);
  };

  const closeViewer = useCallback(() => setViewer(null), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const closeDiff = useCallback(() => setDiffRequest(null), []);

  /**
   * Opens a version of the current document, or the current version for an empty hash.
   * @param hash Commit hash.
   * @returns void
   */
  const openRevision = (hash: string): void => {
    setHistoryOpen(false);
    void navigate(`${location.pathname}${hash ? `?rev=${hash}` : ''}`);
  };

  /**
   * Renders the version line above the document: last change and history, or the banner of a
   * past version.
   * @param current Rendered page.
   * @returns Version line.
   */
  const renderVersionLine = (current: Page) => {
    if (current.revision) {
      const past = current.revision;
      return <div className="revision-banner" role="status">
        <Icon name="history" size={16} />
        <span>{t('history.viewing', { date: formatDate(past.date, language), author: past.author })} <code>{past.short}</code></span>
        <span className="revision-actions">
          <button onClick={() => openRevision('')}>{t('history.backToCurrent')}</button>
          <button onClick={() => setDiffRequest({ kind: 'commit', commit: past })}>{t('history.changes')}</button>
          <button onClick={() => setDiffRequest({ kind: 'range', from: past, to: null })}>{t('history.compareCurrent')}</button>
          <button onClick={() => setHistoryOpen(true)}>{t('history.open')}</button>
        </span>
      </div>;
    }
    if (!current.historyAvailable && !current.lastChange) return null;
    return <div className="doc-meta">
      <span className="doc-meta-icon" aria-hidden="true"><Icon name="history" size={18} /></span>
      <div className="doc-meta-text">
        {current.lastChange
          ? <>
            <strong title={formatDate(current.lastChange.date, language)}>{t('history.updatedAgo', { time: formatRelative(current.lastChange.date, language) })}</strong>
            <span>{formatDate(current.lastChange.date, language)} · {current.lastChange.author}</span>
          </>
          : <strong>{t('history.empty')}</strong>}
      </div>
      {current.dirty && <span className="dirty-badge">{t('history.uncommitted')}</span>}
      {current.historyAvailable && <button className="doc-meta-history" onClick={() => setHistoryOpen(true)}><Icon name="history" size={15} />{t('history.openFull')}</button>}
    </div>;
  };
  const closeAbout = useCallback(() => setAboutOpen(false), []);

  /**
   * Toggles the sidebar: opens or closes the overlay on narrow screens, hides or shows the
   * sidebar on wide screens.
   * @returns void
   */
  const toggleSidebar = (): void => {
    if (narrowScreen) setSidebarOpen((value) => !value);
    else settings.setSidebarCollapsed(!settings.sidebarCollapsed);
  };
  const menuTitle = narrowScreen ? t('header.openMenu') : t(settings.sidebarCollapsed ? 'header.showMenu' : 'header.hideMenu');
  const menuExpanded = narrowScreen ? sidebarOpen : !settings.sidebarCollapsed;

  const pageIndex = sitePages.findIndex((node) => node.path === activeNavPage?.path);
  const previousPage = pageIndex > 0 ? sitePages[pageIndex - 1] : undefined;
  const nextPage = pageIndex >= 0 && pageIndex < sitePages.length - 1 ? sitePages[pageIndex + 1] : undefined;
  const trail = site && activeNavPage?.path ? navTrail(site.nav, activeNavPage.path) : [];
  const crumbs = [currentDomain, currentSystem, selectedEntity].filter((entity, index, list): entity is Entity => Boolean(entity) && list.indexOf(entity) === index);
  const siteErrorText = siteFailed ? t('docs.listError') : '';
  const pageErrorText = pageError === 'notFound' ? t('docs.notFound') : pageError ? t('docs.pageError', { error: pageError }) : '';
  const showToc = Boolean(page) && tocItems.length >= 2;

  /**
   * Renders the documentation tab.
   * @param entity Selected entity.
   * @returns Documentation view.
   */
  const renderDocs = (entity: Entity) => <div className={`documentation-view ${settings.docNavCollapsed ? 'nav-collapsed' : ''} ${showToc ? 'with-toc' : ''}`}>
    <DocNav
      nav={site?.nav ?? null}
      activePath={activeNavPage?.path ?? ''}
      collapsed={settings.docNavCollapsed}
      message={siteErrorText || t('docs.loadingList')}
      onToggle={() => settings.setDocNavCollapsed(!settings.docNavCollapsed)}
      onSelect={openDocument}
    />
    <article className="article">
      {(siteErrorText || pageErrorText) && <div className="notice">{siteErrorText || pageErrorText}</div>}
      {page ? <>
        {trail.length > 1 && <div className="doc-trail" aria-label={t('docs.trail')}>{trail.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</div>}
        {renderVersionLine(page)}
        <MarkdownArticle page={page} hash={location.hash} onLinkClick={handleLink} onOpenViewer={setViewer} onHeadings={setTocItems} entityPath={entity.path} siteRoot={site?.root ?? ''} />
        {(previousPage || nextPage) && <nav className="pager" aria-label={t('pager.label')}>
          {previousPage ? <button onClick={() => openDocument(previousPage.path ?? '')}><small>← {t('pager.previous')}</small><span>{previousPage.title}</span></button> : <span />}
          {nextPage ? <button className="next" onClick={() => openDocument(nextPage.path ?? '')}><small>{t('pager.next')} →</small><span>{nextPage.title}</span></button> : <span />}
        </nav>}
      </> : !siteErrorText && !pageErrorText && <div className="article-loading" aria-label={t('docs.loading', { name: entityLabel(entity) })}><span className="skeleton wide" /><span className="skeleton" /><span className="skeleton" /><span className="skeleton short" /></div>}
    </article>
    {showToc && <PageToc items={tocItems} />}
  </div>;

  /**
   * Renders the active tab of the selected entity.
   * @param entity Selected entity.
   * @returns Tab content.
   */
  const renderTab = (entity: Entity) => {
    if (activeTab === 'relations') return <LoadBoundary message={t('load.graphFailed')} onRetry={retryEntityGraph}>
      <Suspense fallback={<div className="loading-block">{t('app.loadingGraph')}</div>}>
        <EntityGraph entities={entities} selected={entity} dark={settings.resolvedTheme === 'dark'} onOpenEntity={openEntity} />
      </Suspense>
    </LoadBoundary>;
    if (activeTab === 'definition') return <DefinitionView entity={entity} />;
    if (activeTab === 'contents') return <ContentsView entity={entity} entities={entities} onOpen={openEntity} />;
    if (activeTab === 'owned') return <OwnedView entity={entity} entities={entities} onOpen={openEntity} />;
    return renderDocs(entity);
  };

  /**
   * Renders the main area for the current address.
   * @returns Main content.
   */
  const renderMain = () => {
    if (catalogError) return <div className="page"><div className="notice">{t('app.catalogError', { error: catalogError })}</div></div>;
    if (!catalogLoaded) return <div className="empty-state"><span className="spinner" /><p>{t('app.loadingCatalog')}</p></div>;
    if (!route) return <div className="empty-state">
      <Icon name="search" size={28} />
      <h2>{t('app.notFoundTitle')}</h2>
      <p>{t('app.notFoundText', { path: location.pathname })}</p>
      <div className="empty-state-actions"><button className="button" onClick={() => void navigate('/')}>{t('app.openCatalog')}</button><button className="button secondary" onClick={() => setSearchOpen(true)}>{t('app.search')}</button></div>
    </div>;
    if (!selectedEntity) return <HomeView entities={entities} onOpen={openEntity} />;
    return <div className={`page ${activeTab === 'docs' ? 'docs-page' : ''}`}>
      <nav className="catalog-crumbs" aria-label={t('crumbs.label')}>
        <button onClick={() => void navigate('/')}>{t('crumbs.catalog')}</button>
        {crumbs.map((entity) => <button key={entity.ref} className={entity.ref === selectedEntity.ref ? 'current' : ''} onClick={() => openEntity(entity)}>{entityLabel(entity)}</button>)}
      </nav>
      <section className="entity-header">
        <div className="entity-heading">
          <span className={`kind-badge large kind-${selectedEntity.kind.toLowerCase()}`}>{selectedEntity.kind}</span>
          <h1>{entityLabel(selectedEntity)}</h1>
        </div>
        {selectedEntity.metadata.description && <p className="entity-description">{stripProjectTag(selectedEntity.metadata.description)}</p>}
        <EntityProperties entity={selectedEntity} entities={entities} onOpen={openEntity} />
      </section>
      <div className="tabs" role="tablist">
        {tabs.map((tab) => <button key={tab} role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'selected' : ''} onClick={() => openTab(tab)}>
          {t(tabTitles[tab])}{tab === 'contents' && <span className="count">{contentCount}</span>}{tab === 'owned' && <span className="count">{ownedCount}</span>}
        </button>)}
      </div>
      {renderTab(selectedEntity)}
    </div>;
  };

  return <div className="app">
    <Header
      settings={settings}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenAbout={() => setAboutOpen(true)}
      menuTitle={menuTitle}
      menuExpanded={menuExpanded}
      onToggleSidebar={toggleSidebar}
      onHome={() => void navigate('/')}
    />
    <div className="app-body">
      <Sidebar
        entities={entities}
        selectedEntityRef={selectedEntity?.ref ?? ''}
        open={sidebarOpen}
        collapsed={settings.sidebarCollapsed}
        width={settings.sidebarWidth}
        onSelectEntity={openEntity}
        onHome={() => void navigate('/')}
        onClose={() => setSidebarOpen(false)}
        onResize={settings.setSidebarWidth}
        onResetWidth={settings.resetSidebarWidth}
      />
      <main className="content">
        <CatalogProblems problems={problems} />
        <LoadBoundary message={t('load.pageFailed')} resetKeys={[location.pathname, location.search]}>{renderMain()}</LoadBoundary>
      </main>
    </div>
    <SearchDialog open={searchOpen} entities={entities} currentSystem={currentSystem} onClose={() => setSearchOpen(false)} onOpenResult={openSearchResult} />
    <AboutDialog open={aboutOpen} dark={settings.resolvedTheme === 'dark'} onClose={closeAbout} />
    <ImageViewer source={viewer} onClose={closeViewer} />
    {page && <HistoryPanel open={historyOpen} path={page.path} activeRevision={revision} onClose={closeHistory} onOpenRevision={openRevision} onCompare={(request) => { setHistoryOpen(false); setDiffRequest(request); }} />}
    {page && diffRequest && <DiffView path={page.path} request={diffRequest} onClose={closeDiff} />}
    <Tooltip />
  </div>;
};

export default App;
