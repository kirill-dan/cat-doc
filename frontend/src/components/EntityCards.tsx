import { buildMenuGroups, catalogSections, childrenOf, componentGroups, entityLabel, groupSize, kindTitle, ownedGroups, stripProjectTag, type MenuGroup } from '../catalog';
import { useI18n, type Translate } from '../i18n';
import type { Entity } from '../types';
import Icon from './Icon';

type OpenEntity = (entity: Entity) => void;

/**
 * Renders a clickable card of a catalog entity.
 * @param props Entity, catalog and open callback.
 * @returns Entity card.
 */
export const EntityCard = ({ entity, entities, onOpen }: { entity: Entity; entities: Entity[]; onOpen: OpenEntity }) => {
  const { t } = useI18n();
  const children = childrenOf(entity, entities);
  const type = typeof entity.spec?.type === 'string' ? entity.spec.type : '';
  return <button className={`entity-card kind-${entity.kind.toLowerCase()}`} onClick={() => onOpen(entity)}>
    <span className="entity-card-top">
      <span className={`kind-badge kind-${entity.kind.toLowerCase()}`}>{entity.kind}</span>
      {type && <span className="entity-card-type">{type}</span>}
      {entity.docsDir && <span className="entity-card-docs" title={t('cards.hasDocs')}><Icon name="doc" size={13} /></span>}
    </span>
    <strong>{entityLabel(entity)}</strong>
    {entity.metadata.description && <small>{stripProjectTag(entity.metadata.description)}</small>}
    {children.length > 0 && <span className="entity-card-meta">{t('cards.children', { count: children.length })}</span>}
  </button>;
};

/**
 * Renders a group of entity cards with a heading.
 * @param props Menu group, catalog, open callback and nesting flag.
 * @returns Card group.
 */
const CardGroup = ({ group, entities, onOpen, nested = false }: { group: MenuGroup; entities: Entity[]; onOpen: OpenEntity; nested?: boolean }) => <section className={`card-group ${nested ? 'nested' : ''}`}>
  {group.title && <h3>{group.title}<span className="count">{groupSize(group)}</span></h3>}
  {group.entities.length > 0 && <div className="card-grid">{group.entities.map((entity) => <EntityCard key={entity.ref} entity={entity} entities={entities} onOpen={onOpen} />)}</div>}
  {group.subgroups.map((subgroup) => <CardGroup key={subgroup.key} group={subgroup} entities={entities} onOpen={onOpen} nested />)}
</section>;

/**
 * Collects the groups shown on the "Contents" tab: the structure of a component (provided APIs
 * and used resources) and the direct children of an entity.
 * @param entity Parent entity.
 * @param entities Catalog entities.
 * @param t Translate function.
 * @returns Content groups.
 */
export const contentGroups = (entity: Entity, entities: Entity[], t: Translate): MenuGroup[] => [
  ...componentGroups(entity, entities, t),
  ...buildMenuGroups(childrenOf(entity, entities), t, `${entity.ref}|children|`),
];

/**
 * Renders the "Contents" tab: the structure of a component and the direct children of an entity
 * grouped by category.
 * @param props Parent entity, catalog and open callback.
 * @returns Contents view.
 */
export const ContentsView = ({ entity, entities, onOpen }: { entity: Entity; entities: Entity[]; onOpen: OpenEntity }) => {
  const { t } = useI18n();
  const groups = contentGroups(entity, entities, t);
  if (groups.length === 0) {
    return <div className="empty-state"><Icon name="box" size={28} /><h2>{t('contents.emptyTitle')}</h2><p>{t('contents.emptyText', { name: entityLabel(entity) })}</p></div>;
  }
  return <section className="contents-view">
    {groups.map((group) => <CardGroup key={group.key} group={group} entities={entities} onOpen={onOpen} />)}
  </section>;
};

/**
 * Renders the "Owned" tab of a user or a group: the entities it owns, grouped by system.
 * @param props Owner, catalog and open callback.
 * @returns Owned entities view.
 */
export const OwnedView = ({ entity, entities, onOpen }: { entity: Entity; entities: Entity[]; onOpen: OpenEntity }) => {
  const { t } = useI18n();
  return <section className="contents-view">
    {ownedGroups(entity, entities, t).map((group) => <CardGroup key={group.key} group={group} entities={entities} onOpen={onOpen} />)}
  </section>;
};

/**
 * Renders the catalog overview: summary counters and a responsive grid of panels for domains,
 * systems without a domain, shared documentation, teams and other entities outside systems.
 * @param props Catalog and open callback.
 * @returns Home view.
 */
export const HomeView = ({ entities, onOpen }: { entities: Entity[]; onOpen: OpenEntity }) => {
  const { t } = useI18n();
  const sections = catalogSections(entities);
  const memberKinds = ['Component', 'API', 'Resource'];
  const stats = ['Domain', 'System', ...memberKinds].map((kind) => ({ kind, count: entities.filter((entity) => entity.kind === kind).length })).filter((item) => item.count > 0);

  /**
   * Renders a system card with entity counts by kind.
   * @param system System entity.
   * @returns System card.
   */
  const renderSystem = (system: Entity) => {
    const members = entities.filter((entity) => entity.system === system.metadata.name.toLowerCase() && entity.kind !== 'System');
    return <button key={system.ref} className="system-card" onClick={() => onOpen(system)}>
      <span className="system-card-head"><span className="kind-badge">System</span>{system.docsDir && <span className="entity-card-docs" title={t('cards.hasDocs')}><Icon name="doc" size={13} /></span>}</span>
      <strong>{entityLabel(system)}</strong>
      {system.metadata.description && <small>{system.metadata.description}</small>}
      <span className="system-card-stats">{memberKinds.map((kind) => {
        const count = members.filter((entity) => entity.kind === kind).length;
        return count > 0 ? <span key={kind}><b>{count}</b>{kindTitle(kind, t)}</span> : null;
      })}</span>
    </button>;
  };

  /**
   * Renders a panel of the overview grid.
   * @param key Panel key.
   * @param head Panel heading.
   * @param body Panel content.
   * @returns Panel markup.
   */
  const renderPanel = (key: string, head: React.ReactNode, body: React.ReactNode) => <section key={key} className="home-panel">
    <header className="home-panel-head">{head}</header>
    <div className="home-panel-body">{body}</div>
  </section>;

  return <section className="home-view">
    <div className="home-intro">
      <h1>{t('home.title')}</h1>
      <p>{t('home.intro')} <kbd>Ctrl</kbd> <kbd>K</kbd>.</p>
    </div>
    <div className="home-stats">
      {stats.map((item) => <div key={item.kind} className="home-stat"><b>{item.count}</b><span>{kindTitle(item.kind, t)}</span></div>)}
    </div>
    <div className="home-grid">
      {sections.domains.map((domain) => {
        const systems = sections.systemsOf(domain);
        return renderPanel(domain.ref,
          <button className="home-panel-title" onClick={() => onOpen(domain)}>
            <span className="kind-badge">Domain</span><h2>{entityLabel(domain)}</h2>
            {domain.metadata.description && <span>{domain.metadata.description}</span>}
          </button>,
          systems.length > 0 ? <div className="panel-list">{systems.map(renderSystem)}</div> : <p className="muted">{t('home.noSystems')}</p>);
      })}
      {sections.freeSystems.length > 0 && renderPanel('free-systems',
        <div className="home-panel-title static"><h2>{t('section.systems')}</h2></div>,
        <div className="panel-list">{sections.freeSystems.map(renderSystem)}</div>)}
      {sections.documentation.length > 0 && renderPanel('documentation',
        <div className="home-panel-title static"><h2>{t('section.documentation')}</h2><span>{t('home.documentationHint')}</span></div>,
        <div className="panel-list">{sections.documentation.map((entity) => <EntityCard key={entity.ref} entity={entity} entities={entities} onOpen={onOpen} />)}</div>)}
      {sections.groups.length + sections.looseUsers.length > 0 && renderPanel('teams',
        <div className="home-panel-title static"><h2>{t('section.teams')}</h2><span>{t('home.teamsHint')}</span></div>,
        <div className="panel-list">{[...sections.groups, ...sections.looseUsers].map((entity) => <EntityCard key={entity.ref} entity={entity} entities={entities} onOpen={onOpen} />)}</div>)}
      {sections.others.length > 0 && buildMenuGroups(sections.others, t, 'home|').map((group) => renderPanel(group.key,
        <div className="home-panel-title static"><h2>{group.title}</h2></div>,
        <CardGroup group={{ ...group, title: '' }} entities={entities} onOpen={onOpen} nested />))}
    </div>
  </section>;
};
