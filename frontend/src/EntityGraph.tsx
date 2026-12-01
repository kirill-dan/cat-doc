import { useMemo, useState } from 'react';
import dagre from '@dagrejs/dagre';
import { Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { stripProjectTag } from './catalog';
import { useI18n, type TranslationKey } from './i18n';
import type { Entity } from './types';

type RelationGroup = 'dependencies' | 'api' | 'structure' | 'ownership';
type GraphEdge = { source: Entity; target: Entity; type: string };
type EntityNodeData = { entity: Entity; selected: boolean; clickable: boolean; openHint: string };
type EntityNode = Node<EntityNodeData, 'entity'>;

const relationLabels: Record<string, TranslationKey> = {
  partOf: 'graph.rel.partOf',
  dependsOn: 'graph.rel.dependsOn',
  providesApi: 'graph.rel.providesApi',
  consumesApi: 'graph.rel.consumesApi',
  ownedBy: 'graph.rel.ownedBy',
  memberOf: 'graph.rel.memberOf',
  childOf: 'graph.rel.childOf',
};

const relationGroups: Record<string, RelationGroup> = {
  dependsOn: 'dependencies',
  providesApi: 'api',
  consumesApi: 'api',
  partOf: 'structure',
  childOf: 'structure',
  ownedBy: 'ownership',
  memberOf: 'ownership',
};

const groupTitles: Record<RelationGroup, TranslationKey> = {
  dependencies: 'graph.group.dependencies',
  api: 'graph.group.api',
  structure: 'graph.group.structure',
  ownership: 'graph.group.ownership',
};

const inverseRelations: Record<string, string> = {
  hasPart: 'partOf',
  dependencyOf: 'dependsOn',
  apiProvidedBy: 'providesApi',
  apiConsumedBy: 'consumesApi',
  ownerOf: 'ownedBy',
  hasMember: 'memberOf',
  parentOf: 'childOf',
};

const nodeWidth = 230;
const nodeHeight = 68;

/**
 * Returns the edges of an entity in canonical direction.
 * @param byRef Entities by reference.
 * @param entity Entity whose relations are read.
 * @returns Canonical edges.
 */
const entityEdges = (byRef: Map<string, Entity>, entity: Entity): GraphEdge[] => entity.relations.flatMap((relation) => {
  const related = byRef.get(relation.targetRef);
  if (!related) return [];
  const canonicalType = inverseRelations[relation.type] || relation.type;
  return relation.type === canonicalType
    ? [{ source: entity, target: related, type: canonicalType }]
    : [{ source: related, target: entity, type: canonicalType }];
});

/**
 * Collects the edges around the selected entity up to the requested depth.
 * @param entities Catalog entities.
 * @param selected Focus entity.
 * @param depth Number of relation steps from the focus entity.
 * @param groups Enabled relation groups.
 * @returns Unique graph edges.
 */
const collectEdges = (entities: Entity[], selected: Entity, depth: number, groups: Set<RelationGroup>): GraphEdge[] => {
  const byRef = new Map(entities.map((entity) => [entity.ref, entity]));
  const edges = new Map<string, GraphEdge>();
  let frontier = [selected];
  const visited = new Set([selected.ref]);
  for (let step = 0; step < depth; step += 1) {
    const next: Entity[] = [];
    for (const entity of frontier) {
      for (const edge of entityEdges(byRef, entity)) {
        if (!groups.has(relationGroups[edge.type] ?? 'structure')) continue;
        edges.set(`${edge.source.ref}|${edge.type}|${edge.target.ref}`, edge);
        const other = edge.source.ref === entity.ref ? edge.target : edge.source;
        if (!visited.has(other.ref)) {
          visited.add(other.ref);
          next.push(other);
        }
      }
    }
    frontier = next;
  }
  return [...edges.values()];
};

/**
 * Positions graph nodes with a left-to-right layered layout.
 * @param nodes Graph nodes.
 * @param edges Graph edges.
 * @returns Nodes with positions.
 */
const layout = (nodes: EntityNode[], edges: Edge[]): EntityNode[] => {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 26, ranksep: 120, marginx: 20, marginy: 20 });
  graph.setDefaultEdgeLabel(() => ({}));
  nodes.forEach((node) => graph.setNode(node.id, { width: nodeWidth, height: nodeHeight }));
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target));
  dagre.layout(graph);
  return nodes.map((node) => {
    const position = graph.node(node.id);
    return { ...node, position: { x: position.x - nodeWidth / 2, y: position.y - nodeHeight / 2 } };
  });
};

/**
 * Renders a catalog entity as a graph node.
 * @param props Node properties from React Flow.
 * @returns Node markup.
 */
const EntityNodeView = ({ data }: NodeProps<EntityNode>) => <div
  className={`graph-node kind-${data.entity.kind.toLowerCase()} ${data.selected ? 'is-focus' : ''} ${data.clickable ? 'is-clickable' : ''}`}
  title={`${data.entity.kind}: ${data.entity.metadata.name}${data.clickable ? `\n${data.openHint}` : ''}`}
>
  <Handle type="target" position={Position.Left} isConnectable={false} />
  <span className="graph-node-kind">{data.entity.kind}{typeof data.entity.spec?.type === 'string' ? ` · ${data.entity.spec.type}` : ''}</span>
  <strong>{data.entity.metadata.title || data.entity.metadata.name}</strong>
  {data.entity.metadata.description && <small>{stripProjectTag(data.entity.metadata.description)}</small>}
  <Handle type="source" position={Position.Right} isConnectable={false} />
</div>;

const nodeTypes = { entity: EntityNodeView };

/**
 * Renders the relations of the selected entity as an interactive graph. Clicking a node opens the
 * documentation of that entity, or the contract of an API.
 * @param props Catalog entities, focus entity, theme and open callback.
 * @returns Relations graph view.
 */
const EntityGraph = ({ entities, selected, dark, onOpenEntity }: { entities: Entity[]; selected: Entity; dark: boolean; onOpenEntity: (entity: Entity) => void }) => {
  const { t } = useI18n();
  const [depth, setDepth] = useState(1);
  const [groups, setGroups] = useState<Set<RelationGroup>>(() => new Set<RelationGroup>(['dependencies', 'api']));

  const { nodes, edges } = useMemo(() => {
    const graphEdges = collectEdges(entities, selected, depth, groups);
    const nodeEntities = new Map<string, Entity>([[selected.ref, selected]]);
    graphEdges.forEach((edge) => {
      nodeEntities.set(edge.source.ref, edge.source);
      nodeEntities.set(edge.target.ref, edge.target);
    });
    const flowEdges: Edge[] = graphEdges.map((edge) => {
      const group = relationGroups[edge.type] ?? 'structure';
      return {
        id: `${edge.source.ref}|${edge.type}|${edge.target.ref}`,
        source: edge.source.ref,
        target: edge.target.ref,
        type: 'smoothstep',
        label: relationLabels[edge.type] ? t(relationLabels[edge.type]) : edge.type,
        className: `graph-edge edge-${group}`,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: `var(--graph-${group})` },
        style: { stroke: `var(--graph-${group})`, strokeWidth: 1.6 },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 4,
      };
    });
    const flowNodes: EntityNode[] = [...nodeEntities.values()].map((entity) => ({
      id: entity.ref,
      type: 'entity',
      position: { x: 0, y: 0 },
      data: { entity, selected: entity.ref === selected.ref, clickable: entity.ref !== selected.ref, openHint: t('graph.open') },
    }));
    return { nodes: layout(flowNodes, flowEdges), edges: flowEdges };
  }, [entities, selected, depth, groups, t]);

  /**
   * Enables or disables a relation group.
   * @param group Relation group.
   * @returns void
   */
  const toggleGroup = (group: RelationGroup): void => setGroups((current) => {
    const next = new Set(current);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    return next;
  });

  return <section className="graph-view" aria-label={t('graph.label', { name: selected.metadata.name })}>
    <div className="graph-toolbar">
      <div className="graph-filters" role="group" aria-label={t('graph.types')}>
        {(Object.keys(groupTitles) as RelationGroup[]).map((group) => <label key={group} className={`graph-filter edge-${group}`}>
          <input type="checkbox" checked={groups.has(group)} onChange={() => toggleGroup(group)} />
          <i aria-hidden="true" />{t(groupTitles[group])}
        </label>)}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t('graph.depth')}>
        {[1, 2, 3].map((value) => <button key={value} role="radio" aria-checked={depth === value} className={depth === value ? 'active' : ''} onClick={() => setDepth(value)}>{value === 1 ? t('graph.direct') : t('graph.depthN', { n: value })}</button>)}
      </div>
    </div>
    {edges.length === 0
      ? <div className="graph-empty">{t('graph.empty')}</div>
      : <div className="graph-canvas">
        <ReactFlow
          key={`${selected.ref}-${depth}-${[...groups].sort().join(',')}`}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1.1 }}
          minZoom={0.15}
          maxZoom={2}
          nodesDraggable
          nodesConnectable={false}
          edgesFocusable={false}
          forceColorMode={dark ? 'dark' : 'light'}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, node) => { if (node.data.clickable) onOpenEntity(node.data.entity); }}
        >
          <Background gap={20} size={1} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeClassName={(node) => `minimap-node kind-${(node.data as EntityNodeData).entity.kind.toLowerCase()}`} />
        </ReactFlow>
      </div>}
    <p className="graph-hint">{t('graph.hint')}</p>
  </section>;
};

export default EntityGraph;
