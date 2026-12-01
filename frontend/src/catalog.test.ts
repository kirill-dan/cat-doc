import { expect, test } from 'vitest';
import { buildMenuGroups, componentStructure } from './catalog';
import type { Translate } from './i18n';
import type { Entity, Relation } from './types';

/** Returns a catalog entity fixture for frontend unit tests.
 * @param kind Entity kind.
 * @param name Entity name.
 * @param ref Canonical entity reference.
 * @param spec Entity specification.
 * @param relations Entity relations.
 * @returns Catalog entity fixture.
 */
const makeEntity = (kind: string, name: string, ref: string, spec: Record<string, unknown> = {}, relations: Relation[] = []): Entity => ({
  kind,
  ref,
  path: `demo-domain/demo-system/${kind.toLowerCase()}/${name}`,
  domain: 'demo-domain',
  system: 'demo-system',
  metadata: { name, namespace: 'default' },
  spec,
  sourcePath: `${kind.toLowerCase()}/${name}/catdoc.yaml`,
  relations,
});

/** Translates a catalog key to itself for structural tests.
 * @param key Translation key.
 * @returns The key as a string.
 */
const translate: Translate = (key) => key;

/** Returns the name of an entity.
 * @param entity Catalog entity.
 * @returns Entity name.
 */
const entityName = (entity: Entity): string => entity.metadata.name;

/** Returns the reference of an entity.
 * @param entity Catalog entity.
 * @returns Entity reference.
 */
const entityRef = (entity: Entity): string => entity.ref;

/** Checks that menu groups nest resource children under their technology.
 * @returns void
 */
const testMenuGroupsNestResourceChildren = (): void => {
  const service = makeEntity('Component', 'catalog-api', 'component:demo-system/catalog-api', { type: 'service' });
  const database = makeEntity('Resource', 'postgres', 'resource:demo-system/postgres', { type: 'database' });
  const table = makeEntity('Resource', 'app.activity_logs', 'resource:demo-system/app.activity_logs', { type: 'database-table' }, [
    { type: 'dependsOn', targetRef: database.ref },
  ]);
  database.relations.push({ type: 'dependencyOf', targetRef: table.ref });

  const groups = buildMenuGroups([service, database, table], translate);
  const resources = groups.find((group) => group.key === 'resources');

  expect(resources?.subgroups).toHaveLength(1);
  expect(resources?.subgroups[0].title).toBe('postgres');
  expect(resources?.subgroups[0].entities.map(entityName)).toEqual(['postgres', 'app.activity_logs']);
};

/** Checks that a component structure exposes provided APIs and grouped resources.
 * @returns void
 */
const testComponentStructureGroupsAPIsAndTechnologies = (): void => {
  const api = makeEntity('API', 'catalog-api', 'api:demo-system/catalog-api', { type: 'openapi' });
  const database = makeEntity('Resource', 'postgres', 'resource:demo-system/postgres', { type: 'database' });
  const table = makeEntity('Resource', 'app.activity_logs', 'resource:demo-system/app.activity_logs', { type: 'database-table' }, [
    { type: 'dependsOn', targetRef: database.ref },
  ]);
  const component = makeEntity('Component', 'catalog-api', 'component:demo-system/catalog-api', { type: 'service' }, [
    { type: 'providesApi', targetRef: api.ref },
    { type: 'dependsOn', targetRef: database.ref },
    { type: 'dependsOn', targetRef: table.ref },
  ]);
  database.relations.push({ type: 'dependencyOf', targetRef: table.ref });

  const structure = componentStructure(component, [component, api, database, table]);

  expect(structure.apis.map(entityRef)).toEqual([api.ref]);
  expect(structure.technologies).toHaveLength(1);
  expect(structure.technologies[0].technology.ref).toBe(database.ref);
  expect(structure.technologies[0].children.map(entityRef)).toEqual([table.ref]);
  expect(structure.others).toEqual([]);
};

test('buildMenuGroups nests resource children under their technology', testMenuGroupsNestResourceChildren);
test('componentStructure separates APIs and technology resources', testComponentStructureGroupsAPIsAndTechnologies);
