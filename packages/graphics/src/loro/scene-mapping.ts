import {
  IDENTITY,
  inverse,
  type Matrix,
  multiply,
  sameMatrix,
} from '../core/affine';
import { resolveAppearance } from '../core/appearance';
import type { GraphicsDocument, GraphicsItem, ShapeKind } from '../core/model';
import { sortKeysBetween } from '../core/ordering';
import {
  children,
  freezeDocument,
  paintOrder,
  worldMatrix,
} from '../core/scene';
import { canLabel } from '../core/shapes/label';
import { isShape, isShapeKind, shapePayload } from '../core/shapes/registry';
import type { CanvasForest, NodeData } from './schema';

export type SceneProjection = Readonly<{
  document: GraphicsDocument;
  frameConflicts: readonly string[];
  /** The registers each item was read from. */
  sources: ReadonlyMap<string, NodeData>;
}>;

/**
 * Project the shared forest. Items whose registers and place are those of
 * `previous` are kept, so a change to one shape leaves the others identical.
 */
export function readScene(
  forest: CanvasForest,
  rootId: string,
  previous?: SceneProjection
): SceneProjection {
  const items: Record<string, GraphicsItem> = {
    [rootId]: { id: rootId, type: 'surface' },
  };
  const frameConflicts: string[] = [];
  const sources = new Map<string, NodeData>();
  function visit(
    rawNodes: CanvasForest,
    parentId: string,
    parentWorld: Matrix
  ) {
    const nodes = flattenDissolved(rawNodes);
    // Loro owns durable ordering. These keys are a disposable core projection.
    const keys = sortKeysBetween(null, null, nodes.length);
    nodes.forEach((node, index) => {
      const id = node.data.id,
        kind = node.data.kind,
        pose = node.data.pose;
      if (!id || !kind || !pose || Object.hasOwn(items, id))
        throw new Error('Invalid shared scene node');

      // A newer client's kind: leave it, and its subtree, out of this projection.
      if (kind !== 'group' && !isShapeKind(kind)) return;

      const matchingFrame = pose.parentId === parentId;
      sources.set(id, node.data);
      const known = previous?.document.items[id];
      if (
        matchingFrame &&
        known &&
        known.type !== 'surface' &&
        previous?.sources.get(id) === node.data &&
        known.placement.parentId === parentId &&
        known.placement.sortKey === keys[index]
      ) {
        items[id] = known;
        visit(node.children, id, multiply(parentWorld, known.transform));
        return;
      }

      const transform = matchingFrame
        ? pose.transform
        : multiply(inverse(parentWorld), pose.world);
      if (!matchingFrame) frameConflicts.push(id);
      const spatial = {
        id,
        transform,
        placement: { parentId, sortKey: keys[index]! },
      };
      if (kind === 'group') items[id] = { ...spatial, type: 'group' };
      else {
        const fill = node.data.fill,
          stroke = node.data.stroke;
        if (!pose.geometry || fill === undefined || stroke === undefined)
          throw new Error('Invalid shared shape');
        items[id] = {
          ...spatial,
          ...shapePayload(
            kind,
            restoreRegisters(kind, pose.geometry, node.data)
          ),
          appearance: {
            fill,
            stroke,
            strokeWidth: node.data.strokeWidth ?? 2,
            strokeStyle: node.data.strokeStyle ?? 'solid',
            opacity: node.data.opacity ?? 1,
            cornerRadius: node.data.cornerRadius ?? 0,
          },
        };
      }
      visit(node.children, id, multiply(parentWorld, transform));
    });
  }
  visit(forest, rootId, IDENTITY);
  return {
    document: freezeDocument({ rootId, items }),
    frameConflicts,
    sources,
  };
}

function textContent(node: GraphicsItem | undefined): string | null {
  if (node?.type === 'text') return node.geometry.content;
  return canLabel(node) ? (node.geometry.label?.content ?? null) : null;
}
/** Pose and text use separate map registers, so a move cannot overwrite typing. */
function poseGeometry(node: GraphicsItem | undefined) {
  if (!isShape(node)) return null;
  if (node.type === 'text') return { ...node.geometry, content: '' };
  if (node.type === 'artifact') {
    const { html: _html, presentOrder: _order, ...pose } = node.geometry;
    return pose;
  }
  if (canLabel(node)) {
    const { label: _label, ...box } = node.geometry;
    return box;
  }
  return node.geometry;
}
function restoreRegisters(kind: ShapeKind, geometry: object, data: NodeData) {
  const content = data.textContent ?? null;
  const labelStyle = data.labelStyle ?? null;
  if (kind === 'text') return { ...geometry, content };
  if (kind === 'artifact')
    return {
      ...geometry,
      html: data.html ?? '',
      presentOrder: data.presentOrder ?? '',
    };
  if (kind === 'rectangle' || kind === 'ellipse' || kind === 'connector')
    return content !== null && labelStyle
      ? { ...geometry, label: { ...labelStyle, content } }
      : geometry;
  return geometry;
}

function artifactRegisters(node: GraphicsItem) {
  if (node.type !== 'artifact') return { html: null, presentOrder: null };
  return {
    html: node.geometry.html,
    presentOrder: node.geometry.presentOrder,
  };
}

function labelStyle(node: GraphicsItem | undefined): NodeData['labelStyle'] {
  if (!canLabel(node) || !node.geometry.label) return null;
  const { content: _content, ...style } = node.geometry.label;
  return style;
}

/** Build a typed proposal. Mirror owns all generic tree and map operations. */
export function writeScene(
  forest: CanvasForest,
  before: GraphicsDocument,
  next: GraphicsDocument
): CanvasForest {
  if (before.rootId !== next.rootId || next.surface)
    throw new Error('Shared graphics backend supports one unbounded surface');
  const nodes = new Map<string, CanvasForest[number]>();
  const previousChildren = new Map<string, CanvasForest>([
    [before.rootId, forest],
  ]);
  function collect(siblings: CanvasForest) {
    for (const node of siblings) {
      nodes.set(node.data.id, node);
      previousChildren.set(node.data.id, node.children);
      collect(node.children);
    }
  }
  collect(forest);
  for (const id of paintOrder(next)) {
    if (before.items[id] && before.items[id]!.type !== next.items[id]!.type)
      throw new Error('Shared node kinds are immutable');
  }
  const newlyDissolved = new Set<string>();
  for (const [id, old] of Object.entries(before.items)) {
    if (old.type !== 'group' || next.items[id]) continue;
    if (children(before, id).some((childId) => Boolean(next.items[childId]))) {
      newlyDissolved.add(id);
    }
  }
  function project(parent: string): CanvasForest {
    const previous = previousChildren.get(parent) ?? [];
    const projected = keepPreserved(
      previous,
      projectKnown(parent),
      newlyDissolved,
      next.items
    );
    const unchanged =
      projected.length === previous.length &&
      projected.every((node, index) => node === previous[index]);
    return unchanged ? previous : projected;
  }
  function projectKnown(parent: string): CanvasForest {
    return children(next, parent).map((id) => {
      const node = next.items[id]!,
        old = before.items[id],
        previousNode = nodes.get(id),
        previous = previousNode?.data;
      if (node.type === 'surface')
        throw new Error('Surface cannot be a tree node');
      if (previousNode && !previous?.dissolved && old === node) {
        const inside = project(id);
        return inside === previousNode.children
          ? previousNode
          : { data: previousNode.data, children: inside };
      }

      const geometry = poseGeometry(node);
      const poseChanged =
        !previous ||
        !old ||
        old.type === 'surface' ||
        old.placement.parentId !== node.placement.parentId ||
        !sameMatrix(old.transform, node.transform) ||
        JSON.stringify(poseGeometry(old)) !== JSON.stringify(geometry);
      const appearance = isShape(node)
        ? resolveAppearance(node.appearance)
        : {
            fill: 'transparent',
            stroke: 'transparent',
            strokeWidth: 2,
            strokeStyle: 'solid' as const,
            opacity: 1,
            cornerRadius: 0,
          };
      const nextData: NodeData = previous
        ? { ...previous }
        : {
            id,
            kind: node.type,
            pose: {
              parentId: node.placement.parentId,
              transform: node.transform,
              world: worldMatrix(next, id),
              geometry,
            },
            textContent: textContent(node),
            labelStyle: labelStyle(node),
            ...appearance,
            ...artifactRegisters(node),
            dissolved: null,
          };
      if (nextData.dissolved) nextData.dissolved = null;
      if (poseChanged)
        nextData.pose = {
          parentId: node.placement.parentId,
          transform: node.transform,
          world: worldMatrix(next, id),
          geometry,
        };
      nextData.textContent = textContent(node);
      nextData.labelStyle = labelStyle(node);
      if (node.type === 'artifact')
        Object.assign(nextData, artifactRegisters(node));
      if (isShape(node)) writeChangedAppearance(nextData, old, appearance);
      return { data: nextData, children: project(id) };
    });
  }
  return project(next.rootId);
}

/** Write only changed style registers, so concurrent restyles merge per field. */
function writeChangedAppearance(
  nextData: NodeData,
  old: GraphicsItem | undefined,
  appearance: ReturnType<typeof resolveAppearance>
) {
  const oldAppearance = isShape(old)
    ? resolveAppearance(old.appearance)
    : undefined;
  if (!oldAppearance || oldAppearance.fill !== appearance.fill)
    nextData.fill = appearance.fill;
  if (!oldAppearance || oldAppearance.stroke !== appearance.stroke)
    nextData.stroke = appearance.stroke;
  if (!oldAppearance || oldAppearance.strokeStyle !== appearance.strokeStyle)
    nextData.strokeStyle = appearance.strokeStyle;
  for (const key of ['strokeWidth', 'opacity', 'cornerRadius'] as const) {
    if (!oldAppearance || oldAppearance[key] !== appearance[key])
      nextData[key] = appearance[key];
  }
}

const isNewerKind = (node: CanvasForest[number]) =>
  node.data.kind !== 'group' && !isShapeKind(node.data.kind);

const isDissolvedGroup = (node: CanvasForest[number]) =>
  node.data.kind === 'group' && node.data.dissolved === true;

/** Lift live children of dissolved groups into their parent's sibling list. */
function flattenDissolved(nodes: CanvasForest): CanvasForest {
  if (!nodes.some(isDissolvedGroup)) return nodes;
  const flat: CanvasForest[number][] = [];
  for (const node of nodes) {
    if (isDissolvedGroup(node)) flat.push(...flattenDissolved(node.children));
    else flat.push(node);
  }
  return flat;
}

/** Inside a dissolved group, keep only newer-kind nodes and nested dissolved
 * groups; known live children are projected under the enclosing parent. */
function preserveHidden(nodes: CanvasForest): CanvasForest {
  if (nodes.length === 0) return nodes;
  const kept: CanvasForest[number][] = [];
  let same = true;
  for (const node of nodes) {
    if (isNewerKind(node)) {
      kept.push(node);
    } else if (isDissolvedGroup(node)) {
      const inner = preserveHidden(node.children);
      if (inner === node.children) kept.push(node);
      else {
        kept.push({ data: node.data, children: inner });
        same = false;
      }
    } else {
      same = false;
    }
  }
  return same && kept.length === nodes.length ? nodes : kept;
}

/** Keep newer-kind nodes and dissolved groups at their place after the sibling
 * that preceded them; writing the projection alone would delete them. */
function keepPreserved(
  previous: CanvasForest,
  known: CanvasForest,
  newlyDissolved: ReadonlySet<string>,
  nextItems: GraphicsDocument['items']
) {
  const needsPreserve = previous.some(
    (node) =>
      isNewerKind(node) ||
      (isDissolvedGroup(node) && !nextItems[node.data.id]) ||
      newlyDissolved.has(node.data.id)
  );
  if (!needsPreserve) return known;

  const result = [...known];
  let insertAt = 0;
  for (const node of previous) {
    if (isNewerKind(node)) {
      result.splice(insertAt, 0, node);
      insertAt += 1;
      continue;
    }
    if (isDissolvedGroup(node) && !nextItems[node.data.id]) {
      const inner = preserveHidden(node.children);
      const preserved =
        inner === node.children ? node : { data: node.data, children: inner };
      result.splice(insertAt, 0, preserved);
      insertAt += 1;
      continue;
    }
    if (newlyDissolved.has(node.data.id)) {
      result.splice(insertAt, 0, {
        data: { ...node.data, dissolved: true },
        children: preserveHidden(node.children),
      });
      insertAt += 1;
      continue;
    }

    const index = result.findIndex((item) => item.data.id === node.data.id);
    if (index !== -1) insertAt = index + 1;
  }
  return result;
}
