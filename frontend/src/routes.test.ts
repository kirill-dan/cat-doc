import { expect, test } from 'vitest';
import { entityUrl, pageSlug, routeFromPath } from './routes';
import type { Entity } from './types';

const component: Entity = {
  kind: 'Component',
  ref: 'component:demo-system/catalog-api',
  path: 'demo-domain/demo-system/component/catalog-api',
  domain: 'demo-domain',
  system: 'demo-system',
  metadata: { name: 'catalog-api', namespace: 'default' },
  spec: { type: 'service' },
  sourcePath: 'demo-domain/demo-system/catalog-api/catdoc.yaml',
  relations: [],
};

/** Checks conversion of Markdown index files and nested paths to page slugs.
 * @returns void
 */
const testPageSlugHandlesIndexAndNestedPages = (): void => {
  expect(pageSlug('index.md')).toBe('');
  expect(pageSlug('sdk/index.md')).toBe('sdk');
  expect(pageSlug('sdk/methods.md')).toBe('sdk/methods');
};

/** Checks that entity URLs encode path segments and preserve tab routes.
 * @returns void
 */
const testEntityUrlEncodesPathSegments = (): void => {
  const entity = { ...component, path: 'demo-domain/demo system/component/catalog-api' };
  expect(entityUrl(entity)).toBe('/catalog/demo-domain/demo%20system/component/catalog-api');
  expect(entityUrl(component, 'docs', 'sdk/methods')).toBe('/catalog/demo-domain/demo-system/component/catalog-api/docs/sdk/methods');
  expect(entityUrl(component, 'relations')).toBe('/catalog/demo-domain/demo-system/component/catalog-api/relations');
};

/** Checks resolution of canonical and legacy catalog URLs.
 * @returns void
 */
const testRouteFromPathResolvesCanonicalAndLegacyURLs = (): void => {
  expect(routeFromPath('/catalog/demo-domain/demo-system/component/catalog-api/docs/sdk/methods', [component])).toEqual({
    entityRef: component.ref,
    tab: 'docs',
    document: 'sdk/methods',
  });
  expect(routeFromPath('/docs/default/component/catalog-api/catalog-api-overview', [component])).toEqual({
    entityRef: component.ref,
    tab: 'docs',
    document: 'catalog-api-overview',
  });
};

test('pageSlug handles index files and nested pages', testPageSlugHandlesIndexAndNestedPages);
test('entityUrl encodes path segments and builds tabs', testEntityUrlEncodesPathSegments);
test('routeFromPath resolves canonical and legacy URLs', testRouteFromPathResolvesCanonicalAndLegacyURLs);
