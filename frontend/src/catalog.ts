import { hasTranslation, type Translate } from './i18n';
import type { Entity, NavNode } from './types';

export type MenuGroup = { key: string; title: string; entities: Entity[]; subgroups: MenuGroup[] };

/** Navigation tree node: a domain, a system, a section, a category or an entity. */
export type TreeNode = { key: string; title: string; entity?: Entity; children: TreeNode[]; count: number };

const componentTypeOrder = ['service', 'website', 'mobile-app', 'library', 'tool', 'documentation'];
const apiTypeTitles: Record<string, string> = { openapi: 'OpenAPI', asyncapi: 'AsyncAPI', graphql: 'GraphQL', grpc: 'gRPC' };
const childRelationTypes = ['hasPart', 'hasMember', 'parentOf'];

/**
 * Returns a readable plural title for an entity kind.
 * @param kind Entity kind.
 * @param t Translate function.
 * @returns Kind title, or the kind itself for unknown kinds.
 */
export const kindTitle = (kind: string, t: Translate): string => {
  const key = `kind.${kind.toLowerCase()}`;
  return hasTranslation(key) ? t(key) : kind;
};

/**
 * Returns a readable plural title for an entity type of a kind.
 * @param kind Entity kind in lower case.
 * @param type Value of spec.type.
 * @param t Translate function.
 * @returns Type title, or the type itself for unknown types.
 */
export const typeTitle = (kind: string, type: string, t: Translate): string => {
  if (type === 'other') return kind === 'component' || kind === 'resource' ? kindTitle(kind, t) : t('type.other');
  if (kind === 'api') return apiTypeTitles[type] ?? type;
  const key = `type.${kind}.${type}`;
  return hasTranslation(key) ? t(key) : type;
};

/**
 * Flattens a nested MkDocs navigation tree into a depth-first list.
 * @param nodes Navigation nodes.
 * @returns Flattened navigation nodes.
 */
export const flattenNav = (nodes: NavNode[]): NavNode[] => nodes.flatMap((node) => [node, ...(node.children ? flattenNav(node.children) : [])]);

/**
 * Returns the display name of an entity.
 * @param entity Catalog entity.
 * @returns Title or name.
 */
export const entityLabel = (entity: Entity): string => entity.metadata.title || entity.metadata.name;

/**
 * Reads a string field from an entity specification and strips an entity reference prefix.
 * @param entity Catalog entity.
 * @param key Specification field name.
 * @returns Field value or an empty string.
 */
export const specString = (entity: Entity, key: string): string => {
  const value = entity.spec?.[key];
  return typeof value === 'string' ? value.replace(/^[a-z]+:/i, '').split('/').pop() ?? value : '';
};

/**
 * Encodes each path segment for an API URL.
 * @param path Relative file path.
 * @returns Encoded path.
 */
export const pathSegments = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

/**
 * Returns the path of a document relative to its MkDocs docs directory.
 * @param root Docs directory path.
 * @param path Documentation-root-relative file path.
 * @returns The page path within the site.
 */
export const siteDocumentPath = (root: string, path: string): string => path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;

/**
 * Removes a tag such as "[Demo]" from a catalog description.
 * @param value Catalog description.
 * @returns Description without the leading tag.
 */
export const stripProjectTag = (value: string): string => value.replace(/^\s*\[[^\]]+\]\s*/, '');

/**
 * Finds the system entity of an entity. A system is its own system.
 * @param entity Catalog entity.
 * @param entities Catalog entities.
 * @returns System entity or undefined.
 */
export const systemOf = (entity: Entity | null | undefined, entities: Entity[]): Entity | undefined => {
  if (!entity) return undefined;
  if (entity.kind === 'System') return entity;
  return entity.system ? entities.find((candidate) => candidate.kind === 'System' && candidate.metadata.name.toLowerCase() === entity.system) : undefined;
};

/**
 * Finds the domain entity of an entity. A domain is its own domain.
 * @param entity Catalog entity.
 * @param entities Catalog entities.
 * @returns Domain entity or undefined.
 */
export const domainOf = (entity: Entity | null | undefined, entities: Entity[]): Entity | undefined => {
  if (!entity) return undefined;
  if (entity.kind === 'Domain') return entity;
  return entity.domain ? entities.find((candidate) => candidate.kind === 'Domain' && candidate.metadata.name.toLowerCase() === entity.domain) : undefined;
};

/**
 * Returns the direct children of an entity: systems of a domain, entities of a system, members of
 * a group.
 * @param entity Parent entity.
 * @param entities Catalog entities.
 * @returns Child entities.
 */
export const childrenOf = (entity: Entity, entities: Entity[]): Entity[] => {
  const byRef = new Map(entities.map((candidate) => [candidate.ref, candidate]));
  const refs = new Set(entity.relations.filter((relation) => childRelationTypes.includes(relation.type)).map((relation) => relation.targetRef));
  return [...refs].map((ref) => byRef.get(ref)).filter((candidate): candidate is Entity => Boolean(candidate));
};

/**
 * Sorts entities alphabetically by name.
 * @param entities Entities to sort.
 * @returns A new sorted array.
 */
const byName = (entities: Entity[]): Entity[] => [...entities].sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

/**
 * Returns spec.type of an entity or "other".
 * @param entity Catalog entity.
 * @returns Entity type.
 */
const typeOf = (entity: Entity): string => specString(entity, 'type') || 'other';

/**
 * Returns the name of a parent resource as the menu shows it: its title, or its description, or
 * its name, without a project tag such as "[Demo]".
 * @param resource Parent resource, for example a database or a broker.
 * @returns Readable resource name.
 */
export const resourceTitle = (resource: Entity): string => stripProjectTag(resource.metadata.title || resource.metadata.description || resource.metadata.name);

/**
 * Finds the parent resource of a resource: the resource it depends on, such as the database of a
 * table or the broker of a topic.
 * @param entity Catalog entity.
 * @param entities Catalog entities.
 * @returns Parent resource, or undefined for other entities and standalone resources.
 */
export const parentResource = (entity: Entity, entities: Entity[]): Entity | undefined => {
  if (entity.kind !== 'Resource') return undefined;
  const byRef = new Map(entities.map((candidate) => [candidate.ref, candidate]));
  for (const relation of entity.relations) {
    const target = relation.type === 'dependsOn' ? byRef.get(relation.targetRef) : undefined;
    if (target?.kind === 'Resource' && target.ref !== entity.ref) return target;
  }
  return undefined;
};

/**
 * Groups entities into categories: components by type, APIs by contract type, resources by their
 * parent resource (standalone resources by type) and every other kind by kind.
 * @param entities Entities to group.
 * @param t Translate function.
 * @param keyPrefix Prefix that keeps group keys unique across systems.
 * @returns Ordered groups.
 */
export const buildMenuGroups = (entities: Entity[], t: Translate, keyPrefix = ''): MenuGroup[] => {
  const groups: MenuGroup[] = [];
  const components = entities.filter((entity) => entity.kind === 'Component');
  const componentTypes = [...new Set(components.map(typeOf))].sort((left, right) =>
    (componentTypeOrder.indexOf(left) + 1 || 99) - (componentTypeOrder.indexOf(right) + 1 || 99) || left.localeCompare(right));
  for (const type of componentTypes) {
    groups.push({
      key: `${keyPrefix}component-${type}`,
      title: typeTitle('component', type, t),
      entities: byName(components.filter((entity) => typeOf(entity) === type)),
      subgroups: [],
    });
  }

  const apis = entities.filter((entity) => entity.kind === 'API');
  if (apis.length > 0) {
    groups.push({
      key: `${keyPrefix}api`,
      title: kindTitle('api', t),
      entities: [],
      subgroups: [...new Set(apis.map(typeOf))].sort().map((type) => ({
        key: `${keyPrefix}api-${type}`,
        title: typeTitle('api', type, t),
        entities: byName(apis.filter((entity) => typeOf(entity) === type)),
        subgroups: [],
      })),
    });
  }

  const resources = entities.filter((entity) => entity.kind === 'Resource');
  if (resources.length > 0) {
    const resourceRefs = new Set(resources.map((entity) => entity.ref));
    const parentOf = new Map<string, string>();
    for (const resource of resources) {
      const parent = resource.relations.find((relation) => relation.type === 'dependsOn' && resourceRefs.has(relation.targetRef));
      if (parent) parentOf.set(resource.ref, parent.targetRef);
    }
    const parentRefs = new Set(parentOf.values());
    const subgroups: MenuGroup[] = byName(resources.filter((entity) => parentRefs.has(entity.ref))).map((parent) => ({
      key: `${keyPrefix}resource-${parent.ref}`,
      title: resourceTitle(parent),
      entities: [parent, ...byName(resources.filter((entity) => parentOf.get(entity.ref) === parent.ref))],
      subgroups: [],
    }));
    const standalone = resources.filter((entity) => !parentOf.has(entity.ref) && !parentRefs.has(entity.ref));
    for (const type of [...new Set(standalone.map(typeOf))].sort()) {
      subgroups.push({ key: `${keyPrefix}resource-type-${type}`, title: typeTitle('resource', type, t), entities: byName(standalone.filter((entity) => typeOf(entity) === type)), subgroups: [] });
    }
    groups.push({ key: `${keyPrefix}resources`, title: kindTitle('resource', t), entities: [], subgroups });
  }

  const otherKinds = [...new Set(entities.map((entity) => entity.kind))].filter((kind) => !['Component', 'API', 'Resource'].includes(kind)).sort();
  for (const kind of otherKinds) {
    groups.push({ key: `${keyPrefix}kind-${kind}`, title: kindTitle(kind, t), entities: byName(entities.filter((entity) => entity.kind === kind)), subgroups: [] });
  }
  return groups;
};

/**
 * Returns the entities an entity owns, by its ownerOf relations.
 * @param entity Owner: a user or a group.
 * @param entities Catalog entities.
 * @returns Owned entities.
 */
export const ownedEntities = (entity: Entity, entities: Entity[]): Entity[] => {
  const byRef = new Map(entities.map((candidate) => [candidate.ref, candidate]));
  const refs = new Set(entity.relations.filter((relation) => relation.type === 'ownerOf').map((relation) => relation.targetRef));
  return [...refs].map((ref) => byRef.get(ref)).filter((candidate): candidate is Entity => Boolean(candidate));
};

/**
 * Groups the entities an entity owns by system: one group per system, ordered by name, and one
 * group for entities outside systems at the end. Inside a group entities are split into the same
 * categories as in the menu.
 * @param entity Owner: a user or a group.
 * @param entities Catalog entities.
 * @param t Translate function.
 * @returns Owned entity groups.
 */
export const ownedGroups = (entity: Entity, entities: Entity[], t: Translate): MenuGroup[] => {
  const bySystem = new Map<string, Entity[]>();
  for (const owned of ownedEntities(entity, entities)) {
    const system = owned.kind === 'System' ? owned.metadata.name.toLowerCase() : owned.system ?? '';
    bySystem.set(system, [...(bySystem.get(system) ?? []), owned]);
  }
  const systems = [...bySystem.keys()].filter(Boolean).sort();
  const groups = systems.map((name): MenuGroup => {
    const system = entities.find((candidate) => candidate.kind === 'System' && candidate.metadata.name.toLowerCase() === name);
    return { key: `${entity.ref}|owned|${name}`, title: system ? entityLabel(system) : name, entities: [], subgroups: buildMenuGroups(bySystem.get(name) ?? [], t, `${entity.ref}|owned|${name}|`) };
  });
  const outside = bySystem.get('') ?? [];
  if (outside.length > 0) {
    groups.push({ key: `${entity.ref}|owned|`, title: t('owned.outside'), entities: [], subgroups: buildMenuGroups(outside, t, `${entity.ref}|owned||`) });
  }
  return groups;
};

/**
 * Counts entities in a menu group including its subgroups.
 * @param group Menu group.
 * @returns Total number of entities.
 */
export const groupSize = (group: MenuGroup): number => group.entities.length + group.subgroups.reduce((total, subgroup) => total + groupSize(subgroup), 0);

/**
 * Creates a tree node for an entity.
 * @param entity Catalog entity.
 * @param children Child nodes.
 * @returns Tree node.
 */
const entityNode = (entity: Entity, children: TreeNode[] = [], keyPrefix = ''): TreeNode => ({ key: `${keyPrefix}${entity.ref}`, title: entityLabel(entity), entity, children, count: children.length });

/**
 * Converts a menu group to a tree node.
 * @param group Menu group.
 * @returns Tree node.
 */
const groupToNode = (group: MenuGroup, keyPrefix = ''): TreeNode => ({
  key: group.key,
  title: group.title,
  count: groupSize(group),
  children: [...group.entities.map((entity) => entityNode(entity, [], keyPrefix)), ...group.subgroups.map((subgroup) => groupToNode(subgroup, keyPrefix))],
});

/** Structure of a component: provided APIs, used technologies with their used child resources and other resources. */
export type ComponentStructure = { apis: Entity[]; technologies: { technology: Entity; children: Entity[] }[]; others: Entity[] };

/**
 * Returns the display title of a technology resource: its description without the project tag
 * ("[Demo] PostgreSQL" becomes "PostgreSQL"), or its name.
 * @param resource Technology resource.
 * @returns Title.
 */
export const technologyTitle = (resource: Entity): string => stripProjectTag(resource.metadata.title || resource.metadata.description || resource.metadata.name);

/**
 * Builds the structure of a component from its relations. The resources stay where they are in
 * the catalog; they are only shown under every component that uses them. A technology is a
 * resource without a parent resource (postgres, kafka, redis). Every used table, topic or set is
 * placed under its technology, and a technology used directly or through its children is listed
 * once.
 * @param component Component entity.
 * @param entities Catalog entities.
 * @returns Component structure, empty for other kinds.
 */
export const componentStructure = (component: Entity, entities: Entity[]): ComponentStructure => {
  const empty: ComponentStructure = { apis: [], technologies: [], others: [] };
  if (component.kind !== 'Component') return empty;
  const byRef = new Map(entities.map((entity) => [entity.ref, entity]));
  /**
   * Resolves the targets of a relation type.
   * @param type Relation type.
   * @param kind Expected target kind.
   * @returns Target entities.
   */
  const targets = (type: string, kind: string): Entity[] => [...new Set(component.relations.filter((relation) => relation.type === type).map((relation) => relation.targetRef))]
    .map((ref) => byRef.get(ref))
    .filter((entity): entity is Entity => entity?.kind === kind);
  /**
   * Finds the parent resource of a resource.
   * @param resource Resource entity.
   * @returns Parent resource or undefined.
   */
  const parentOf = (resource: Entity): Entity | undefined => resource.relations
    .filter((relation) => relation.type === 'dependsOn')
    .map((relation) => byRef.get(relation.targetRef))
    .find((target) => target?.kind === 'Resource');
  /**
   * Checks whether other resources depend on a resource.
   * @param resource Resource entity.
   * @returns Whether the resource is a technology with child resources.
   */
  const hasChildren = (resource: Entity): boolean => resource.relations.some((relation) => relation.type === 'dependencyOf' && byRef.get(relation.targetRef)?.kind === 'Resource');

  const technologies = new Map<string, { technology: Entity; children: Entity[] }>();
  const others: Entity[] = [];
  for (const resource of byName(targets('dependsOn', 'Resource'))) {
    const parent = parentOf(resource);
    if (parent) {
      const entry = technologies.get(parent.ref) ?? { technology: parent, children: [] };
      entry.children.push(resource);
      technologies.set(parent.ref, entry);
    } else if (hasChildren(resource) || !resource.spec?.type || ['database', 'broker', 'cache', 'object-storage'].includes(typeOf(resource))) {
      if (!technologies.has(resource.ref)) technologies.set(resource.ref, { technology: resource, children: [] });
    } else {
      others.push(resource);
    }
  }
  return {
    apis: byName(targets('providesApi', 'API')),
    technologies: [...technologies.values()].sort((left, right) => technologyTitle(left.technology).localeCompare(technologyTitle(right.technology))),
    others,
  };
};

/**
 * Converts the structure of a component to card groups for the "Contents" tab.
 * @param component Component entity.
 * @param entities Catalog entities.
 * @param t Translate function.
 * @returns Card groups: APIs, one group per technology and other resources.
 */
export const componentGroups = (component: Entity, entities: Entity[], t: Translate): MenuGroup[] => {
  const structure = componentStructure(component, entities);
  const prefix = `${component.ref}>`;
  const groups: MenuGroup[] = [];
  if (structure.apis.length > 0) groups.push({ key: `${prefix}api`, title: kindTitle('api', t), entities: structure.apis, subgroups: [] });
  for (const { technology, children } of structure.technologies) {
    groups.push({ key: `${prefix}${technology.ref}`, title: technologyTitle(technology), entities: [technology, ...children], subgroups: [] });
  }
  for (const type of [...new Set(structure.others.map(typeOf))].sort()) {
    groups.push({ key: `${prefix}type-${type}`, title: typeTitle('resource', type, t), entities: structure.others.filter((resource) => typeOf(resource) === type), subgroups: [] });
  }
  return groups;
};

/**
 * Adds the component structure as children of component nodes: APIs and other resources as
 * items, every technology as an item titled by the technology with its used tables, topics or
 * sets inside.
 * @param nodes Tree nodes.
 * @param entities Catalog entities.
 * @returns Tree nodes with expandable components.
 */
const withComponentStructure = (nodes: TreeNode[], entities: Entity[]): TreeNode[] => nodes.map((node) => {
  if (node.entity?.kind === 'Component' && node.children.length === 0) {
    const structure = componentStructure(node.entity, entities);
    const keyPrefix = `${node.key}>`;
    const children: TreeNode[] = [
      ...structure.apis.map((api) => entityNode(api, [], keyPrefix)),
      ...structure.technologies.map(({ technology, children: used }) => ({
        ...entityNode(technology, used.map((resource) => entityNode(resource, [], `${keyPrefix}${technology.ref}>`)), keyPrefix),
        title: technologyTitle(technology),
      })),
      ...structure.others.map((resource) => entityNode(resource, [], keyPrefix)),
    ];
    if (children.length === 0) return node;
    const count = structure.apis.length + structure.others.length + structure.technologies.reduce((total, item) => total + Math.max(1, item.children.length), 0);
    return { ...node, children, count };
  }
  return node.children.length > 0 ? { ...node, children: withComponentStructure(node.children, entities) } : node;
});

/**
 * Builds a system node with its entities grouped by category.
 * @param system System entity.
 * @param entities Catalog entities.
 * @param t Translate function.
 * @returns Tree node.
 */
const systemNode = (system: Entity, entities: Entity[], t: Translate): TreeNode => {
  const members = entities.filter((entity) => entity.system === system.metadata.name.toLowerCase() && entity.kind !== 'System' && entity.kind !== 'Domain');
  const children = withComponentStructure(buildMenuGroups(members, t, `${system.ref}|`).map((group) => groupToNode(group)), entities);
  return { ...entityNode(system, children), count: members.length };
};

/**
 * Splits catalog entities into the top-level parts of the catalog.
 * @param entities Catalog entities.
 * @returns Domains, systems without a domain, shared documentation, teams and other entities.
 */
export const catalogSections = (entities: Entity[]) => {
  const domains = byName(entities.filter((entity) => entity.kind === 'Domain'));
  const domainNames = new Set(domains.map((domain) => domain.metadata.name.toLowerCase()));
  const systems = byName(entities.filter((entity) => entity.kind === 'System'));
  const systemNames = new Set(systems.map((system) => system.metadata.name.toLowerCase()));
  const outside = entities.filter((entity) => entity.kind !== 'Domain' && entity.kind !== 'System' && (!entity.system || !systemNames.has(entity.system)));
  const documentation = byName(outside.filter((entity) => entity.kind === 'Component' && typeOf(entity) === 'documentation'));
  const groups = byName(outside.filter((entity) => entity.kind === 'Group'));
  const users = byName(outside.filter((entity) => entity.kind === 'User'));
  const groupedUsers = new Set(groups.flatMap((group) => group.relations.filter((relation) => relation.type === 'hasMember').map((relation) => relation.targetRef)));
  return {
    domains,
    systemsOf: (domain: Entity) => systems.filter((system) => system.domain === domain.metadata.name.toLowerCase()),
    freeSystems: systems.filter((system) => !system.domain || !domainNames.has(system.domain)),
    documentation,
    groups,
    looseUsers: users.filter((user) => !groupedUsers.has(user.ref)),
    others: outside.filter((entity) => !documentation.includes(entity) && entity.kind !== 'Group' && entity.kind !== 'User'),
  };
};

/**
 * Builds the navigation tree: domains with their systems and the systems with their entities,
 * then systems without a domain, shared documentation, teams with their members and other
 * entities outside systems grouped by kind and type.
 * @param entities Catalog entities.
 * @param t Translate function.
 * @returns Top-level tree nodes.
 */
export const buildCatalogTree = (entities: Entity[], t: Translate): TreeNode[] => {
  const sections = catalogSections(entities);
  const byRef = new Map(entities.map((entity) => [entity.ref, entity]));
  const nodes: TreeNode[] = sections.domains.map((domain) => entityNode(domain, sections.systemsOf(domain).map((system) => systemNode(system, entities, t))));
  if (sections.freeSystems.length > 0) {
    nodes.push({ key: 'section-systems', title: t('section.systems'), children: sections.freeSystems.map((system) => systemNode(system, entities, t)), count: sections.freeSystems.length });
  }
  if (sections.documentation.length > 0) {
    nodes.push({ key: 'section-documentation', title: t('section.documentation'), children: withComponentStructure(sections.documentation.map((entity) => entityNode(entity)), entities), count: sections.documentation.length });
  }
  if (sections.groups.length + sections.looseUsers.length > 0) {
    const groupNodes = sections.groups.map((group) => entityNode(group, byName(group.relations
      .filter((relation) => relation.type === 'hasMember')
      .map((relation) => byRef.get(relation.targetRef))
      .filter((member): member is Entity => Boolean(member))).map((member) => entityNode(member))));
    const children = [...groupNodes, ...sections.looseUsers.map((user) => entityNode(user))];
    nodes.push({ key: 'section-teams', title: t('section.teams'), children, count: children.length });
  }
  for (const group of buildMenuGroups(sections.others, t, 'section|')) nodes.push(...withComponentStructure([groupToNode(group)], entities));
  return nodes;
};

/**
 * Counts the leading keys two tree paths share.
 * @param left First path.
 * @param right Second path.
 * @returns Number of shared leading keys.
 */
const sharedPrefix = (left: string[], right: string[]): number => {
  let length = 0;
  while (length < left.length && length < right.length && left[length] === right[length]) length += 1;
  return length;
};

/**
 * Finds the keys of all tree nodes on the way to an entity. An entity can appear in several
 * places of the tree (an API under the component that provides it and in the API section of the
 * system, a shared resource under every component that uses it). The place the user clicked wins;
 * otherwise the place closest to the previous selection, so a link from a component page to its
 * API keeps the menu at that component; otherwise the place where the entity is registered in the
 * catalog (outside component structures).
 * @param nodes Tree nodes.
 * @param ref Entity reference.
 * @param preferredKey Key of the node the user clicked last.
 * @param previousPath Keys of the path to the previous selection.
 * @returns Keys of ancestor nodes, or an empty list when the entity is not in the tree.
 */
export const treeAncestors = (nodes: TreeNode[], ref: string, preferredKey = '', previousPath: string[] = []): string[] => {
  /**
   * Collects all paths to the entity.
   * @param list Nodes to search.
   * @param path Keys of the current branch.
   * @returns Paths of node keys.
   */
  const collect = (list: TreeNode[], path: string[]): string[][] => list.flatMap((node) => {
    const current = [...path, node.key];
    return [...(node.entity?.ref === ref ? [current] : []), ...collect(node.children, current)];
  });
  const paths = collect(nodes, []);
  const clicked = paths.find((path) => path[path.length - 1] === preferredKey);
  if (clicked) return clicked;
  if (paths.length > 1 && previousPath.length > 0) {
    const closeness = paths.map((path) => sharedPrefix(path, previousPath));
    const best = Math.max(...closeness);
    const closest = paths.filter((_, index) => closeness[index] === best);
    if (closest.length === 1) return closest[0];
    return closest.find((path) => !path[path.length - 1].includes('>')) ?? closest[0];
  }
  return paths.find((path) => !path[path.length - 1].includes('>'))
    ?? paths[0]
    ?? [];
};
