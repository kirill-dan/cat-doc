import type { Entity } from './types';

export type RouteTab = 'docs' | 'definition' | 'relations' | 'contents' | 'owned';

/**
 * Application route. An empty entityRef means the home page. A null tab means the default tab of
 * the entity. The document is a page slug inside the entity documentation: the page path without
 * ".md" and without a trailing "index", so "index.md" is "" and "merchants/index.md" is "merchants".
 */
export type AppRoute = { entityRef: string; tab: RouteTab | null; document: string };

const tabs: RouteTab[] = ['docs', 'definition', 'relations', 'contents', 'owned'];

/**
 * Converts a documentation page path to its URL slug.
 * @param path Page path relative to the docs directory, for example "merchants/index.md".
 * @returns Page slug, for example "merchants".
 */
export const pageSlug = (path: string): string => path
  .replace(/\.md$/i, '')
  .replace(/(^|\/)index$/i, '')
  .replace(/\/+$/, '');

/**
 * Encodes each segment of a slash-separated path for a URL.
 * @param path Path to encode.
 * @returns Encoded path.
 */
const encodePath = (path: string): string => path.split('/').filter(Boolean).map(encodeURIComponent).join('/');

/**
 * Builds the URL of an entity page.
 * @param entity Catalog entity.
 * @param tab Tab to open, or null for the default tab.
 * @param document Page slug for the documentation tab.
 * @returns Application pathname.
 */
export const entityUrl = (entity: Entity, tab: RouteTab | null = null, document = ''): string => {
  const base = `/catalog/${encodePath(entity.path)}`;
  if (!tab) return base;
  if (tab !== 'docs') return `${base}/${tab}`;
  const slug = encodePath(document);
  return slug ? `${base}/docs/${slug}` : `${base}/docs`;
};

// Must match blockedExtensions in backend/internal/router/build.go. Diagram sources are blocked
// because pages show them as SVG rendered by Kroki; images are always allowed.
const blockedExtensions = new Set([
  '.md', '.markdown', '.yaml', '.yml', '.env', '.toml', '.ini', '.conf', '.cfg', '.properties',
  '.d2', '.puml', '.plantuml', '.pu', '.iuml', '.mmd', '.mermaid', '.dot', '.gv',
]);

/**
 * Checks whether a documentation file may be downloaded, by the same rule as the server: it has
 * an extension, the extension is not blocked and no part of the path is hidden.
 * @param path File path relative to the documentation folder of an entity.
 * @returns Whether the server gives the file out.
 */
export const isDownloadable = (path: string): boolean => {
  const segments = path.split('/');
  if (segments.some((segment) => !segment || segment.startsWith('.'))) return false;
  const name = segments[segments.length - 1];
  const dot = name.lastIndexOf('.');
  return dot > 0 && !blockedExtensions.has(name.slice(dot).toLowerCase());
};

/** Where a relative file reference of a documentation page leads. */
export type AttachmentLink = { kind: 'attachment'; url: string } | { kind: 'blocked' };

/**
 * Converts a relative reference from a documentation page to a file, such as an image or a
 * presentation, to its catalog address "/catalog/{entity}/docs/{file}". References to pages,
 * folders, anchors and external addresses are not attachments.
 * @param reference Value of a src or href attribute.
 * @param pagePath Page path relative to the documentation root.
 * @param siteRoot Docs directory of the entity relative to the documentation root; empty while it is unknown.
 * @param entityPath Catalog path of the entity.
 * @returns Attachment address, a blocked file, or null for other references.
 */
export const attachmentLink = (reference: string, pagePath: string, siteRoot: string, entityPath: string): AttachmentLink | null => {
  const value = reference.trim();
  if (!siteRoot || !value || value.startsWith('#') || value.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  const pathPart = value.split(/[?#]/)[0];
  const lastSegment = pathPart.split('/').pop() ?? '';
  if (!lastSegment.includes('.') || /\.md$/i.test(pathPart)) return null;
  let resolved = '';
  try {
    resolved = decodeURIComponent(new URL(pathPart, `http://catdoc.local/${pagePath}`).pathname.replace(/^\//, ''));
  } catch {
    return { kind: 'blocked' };
  }
  const inside = siteRoot === '.' ? resolved : resolved.startsWith(`${siteRoot}/`) ? resolved.slice(siteRoot.length + 1) : '';
  if (!inside || !isDownloadable(inside)) return { kind: 'blocked' };
  return { kind: 'attachment', url: `/catalog/${encodePath(entityPath)}/docs/${inside.split('/').map(encodeURIComponent).join('/')}` };
};

/**
 * Builds the canonical URL of a route.
 * @param route Application route.
 * @param entities Catalog entities.
 * @returns Application pathname.
 */
export const routeToPath = (route: AppRoute, entities: Entity[]): string => {
  const entity = entities.find((candidate) => candidate.ref === route.entityRef);
  return entity ? entityUrl(entity, route.tab, route.document) : '/';
};

/**
 * Finds an entity by a name from a legacy URL. Legacy names may still carry the system prefix and
 * the technology prefix, for example "demo-system.postgres.app.activity_logs".
 * @param entities Catalog entities.
 * @param kind Entity kind from the URL.
 * @param name Entity name from the URL.
 * @returns Matching entity.
 */
const findLegacyEntity = (entities: Entity[], kind: string, name: string): Entity | undefined => {
  const lowerName = name.toLowerCase();
  const sameKind = entities.filter((entity) => entity.kind.toLowerCase() === kind.toLowerCase());
  return sameKind.find((entity) => entity.metadata.name.toLowerCase() === lowerName)
    ?? sameKind.find((entity) => entity.system && `${entity.system}.${entity.metadata.name}`.toLowerCase() === lowerName)
    ?? sameKind.find((entity) => entity.system && lowerName.startsWith(`${entity.system}.`) && lowerName.endsWith(`.${entity.metadata.name.toLowerCase()}`));
};

/**
 * Converts the tail of a legacy URL to a tab and page slug.
 * @param rest URL segments after the entity.
 * @returns Tab and document slug.
 */
const legacyTail = (rest: string[]): { tab: RouteTab | null; document: string } => {
  if (rest[0] === 'docs') return { tab: 'docs', document: pageSlug(rest.slice(1).join('/')) };
  if (rest[0] === 'relations' || rest[0] === 'definition') return { tab: rest[0], document: '' };
  return { tab: null, document: '' };
};

/**
 * Resolves a browser pathname to a route. Besides "/catalog/..." it understands the legacy
 * addresses "/projects/{project}/entities/{kind}/{namespace}/{name}/...",
 * "/entities/{kind}/{namespace}/{name}/...", the Backstage catalog address
 * "/catalog/default/{kind}/{name}/..." and the TechDocs address "/docs/{namespace}/{kind}/{name}/...".
 * @param pathname Browser pathname.
 * @param entities Catalog entities.
 * @returns Route, or null when the address does not match any entity.
 */
export const routeFromPath = (pathname: string, entities: Entity[]): AppRoute | null => {
  const segments = pathname.split('/').filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  if (segments.length === 0) return { entityRef: '', tab: null, document: '' };

  if (segments[0] === 'catalog') {
    const rest = segments.slice(1);
    const byPath = new Map(entities.map((entity) => [entity.path.toLowerCase(), entity]));
    for (let length = rest.length; length > 0; length -= 1) {
      const entity = byPath.get(rest.slice(0, length).join('/').toLowerCase());
      if (!entity) continue;
      const tail = rest.slice(length);
      if (tail.length === 0) return { entityRef: entity.ref, tab: null, document: '' };
      const tab = tail[0] as RouteTab;
      if (!tabs.includes(tab)) continue;
      if (tab !== 'docs' && tail.length > 1) continue;
      return { entityRef: entity.ref, tab, document: tab === 'docs' ? pageSlug(tail.slice(1).join('/')) : '' };
    }
    if (rest[0] !== 'default' || rest.length < 3) return null;
  }

  let kind = '';
  let name = '';
  let rest: string[] = [];
  if (segments[0] === 'catalog') {
    [kind, name] = segments.slice(2, 4);
    rest = segments.slice(4);
  } else if (segments[0] === 'projects' && segments[2] === 'entities' && segments.length >= 6) {
    [kind, , name] = segments.slice(3, 6);
    rest = segments.slice(6);
  } else if (segments[0] === 'projects' && segments.length === 2) {
    const system = entities.find((entity) => entity.kind === 'System' && entity.metadata.name.toLowerCase() === segments[1].toLowerCase());
    return system ? { entityRef: system.ref, tab: null, document: '' } : null;
  } else if (segments[0] === 'entities' && segments.length >= 4) {
    [kind, , name] = segments.slice(1, 4);
    rest = segments.slice(4);
  } else if (segments[0] === 'docs' && segments.length >= 4) {
    [, kind, name] = segments.slice(1, 4);
    rest = ['docs', ...segments.slice(4)];
  } else {
    return null;
  }
  const entity = findLegacyEntity(entities, kind, name);
  return entity ? { entityRef: entity.ref, ...legacyTail(rest) } : null;
};
