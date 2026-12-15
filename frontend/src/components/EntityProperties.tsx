import { domainOf, entityLabel, specString, systemOf } from '../catalog';
import { useI18n, type TranslationKey } from '../i18n';
import type { Entity } from '../types';
import Icon from './Icon';

type EntityPropertiesProps = { entity: Entity; entities: Entity[]; onOpen: (entity: Entity) => void };

/**
 * Reads a string field of spec.profile, which users and groups use for a display name and email.
 * @param entity Catalog entity.
 * @param key Profile field.
 * @returns Field value, or an empty string.
 */
const profileValue = (entity: Entity, key: string): string => {
  const profile = entity.spec?.profile;
  const value = typeof profile === 'object' && profile !== null ? (profile as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' ? value.trim() : '';
};

/**
 * Renders the properties of an entity as a readable panel. Owner, system and domain are links to
 * the corresponding catalog entities.
 * @param props Entity, catalog and open callback.
 * @returns Properties panel or nothing when the entity has no properties.
 */
const EntityProperties = ({ entity, entities, onOpen }: EntityPropertiesProps) => {
  const { t } = useI18n();
  const byRef = new Map(entities.map((candidate) => [candidate.ref, candidate]));
  const type = specString(entity, 'type');
  const ownerRef = entity.relations.find((relation) => relation.type === 'ownedBy')?.targetRef;
  const owner = ownerRef ? byRef.get(ownerRef) : undefined;
  const ownerName = owner ? entityLabel(owner) : specString(entity, 'owner');
  const system = entity.kind === 'System' ? undefined : systemOf(entity, entities);
  const domain = entity.kind === 'Domain' ? undefined : domainOf(entity, entities);
  const links = entity.metadata.links ?? [];
  const displayName = profileValue(entity, 'displayName');
  const email = profileValue(entity, 'email');
  const teams = [...new Set(entity.relations.filter((relation) => relation.type === 'memberOf').map((relation) => relation.targetRef))]
    .map((ref) => byRef.get(ref)).filter((team): team is Entity => Boolean(team));
  const memberCount = new Set(entity.relations.filter((relation) => relation.type === 'hasMember').map((relation) => relation.targetRef)).size;

  /**
   * Renders a link to a catalog entity.
   * @param target Target entity.
   * @returns Entity link button.
   */
  const entityLink = (target: Entity) => <button className="prop-link" onClick={() => onOpen(target)}>
    <span className={`kind-badge kind-${target.kind.toLowerCase()}`}>{target.kind.slice(0, 1)}</span>{entityLabel(target)}
  </button>;

  const items: { key: string; label: TranslationKey; value: React.ReactNode }[] = [];
  if (displayName) items.push({ key: 'name', label: 'fact.name', value: <span className="prop-value">{displayName}</span> });
  if (email) items.push({ key: 'email', label: 'fact.email', value: <a className="prop-link" href={`mailto:${email}`}>{email}</a> });
  if (teams.length > 0) items.push({ key: 'team', label: 'fact.team', value: <span className="prop-link-list">{teams.map((team) => <span key={team.ref}>{entityLink(team)}</span>)}</span> });
  if (memberCount > 0) items.push({ key: 'members', label: 'fact.members', value: <span className="prop-value">{memberCount}</span> });
  if (type) items.push({ key: 'type', label: 'fact.type', value: <span className="prop-value">{type}</span> });
  if (ownerName) items.push({ key: 'owner', label: 'fact.owner', value: owner ? entityLink(owner) : <span className="prop-value">{ownerName}</span> });
  if (system) items.push({ key: 'system', label: 'fact.system', value: entityLink(system) });
  if (domain) items.push({ key: 'domain', label: 'fact.domain', value: entityLink(domain) });
  if (links.length > 0) {
    items.push({
      key: 'links',
      label: 'fact.links',
      value: <span className="prop-link-list">{links.map((link) => <a key={link.url} className="prop-link" href={link.url} target="_blank" rel="noreferrer">{link.title || link.url}<Icon name="external" size={13} /></a>)}</span>,
    });
  }
  if (items.length === 0) return null;

  return <dl className="entity-props">
    {items.map((item) => <div key={item.key} className={`entity-prop prop-${item.key}`}>
      <dt>{t(item.label)}</dt>
      <dd>{item.value}</dd>
    </div>)}
  </dl>;
};

export default EntityProperties;
