import {
  batch,
  createMemo,
  createRenderEffect,
  createSelector,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
  untrack,
} from 'solid-js';
import {
  attachCameraControls,
  type GraphicsHover,
  type GraphicsInputOptions,
  resizeCursor,
} from '../browser';
import { selectionTarget } from '../browser/selection-target';
import {
  corners,
  cssMatrix,
  IDENTITY,
  multiply,
  transformPoint,
  translation,
} from '../core/affine';
import { screenToWorld, worldToScreen } from '../core/camera';
import { carriedShapes, connectorWorldView } from '../core/connectors';
import type { GraphicsEditor } from '../core/editor';
import type { GraphicsDocument, Point, ShapeItem } from '../core/model';
import { isRadiusHandle } from '../core/radius';
import { isResizeEdge, resizeHandles } from '../core/resize';
import { selectionFrame } from '../core/selection-frame';
import {
  rotationKnobOffset,
  rotationKnobPoint,
} from '../core/selection-handles';
import { isShape, isShapeKind, shapeDefinition } from '../core/shapes/registry';
import { selectedShapeIds } from '../core/style-selection';
import type { ViewSize } from '../core/visible-scene';
import { createSceneMounts } from './create-scene-mounts';
import { createShapeView } from './create-shape-view';
import { DotGrid } from './dot-grid-view';
import { DEFAULT_GRAPHICS_LABELS, type GraphicsLabels } from './labels';
import { RadiusHandles } from './radius-handles';
import { ShapeSelectionOutline } from './selection-outline';
import { SELECTION_COLOR, SELECTION_FILL } from './selection-theme';
import {
  defaultRenderers,
  type ItemRenderers,
  ShapeView,
} from './shape-renderers';
import { TextVisibleContext } from './shapes/text';

export type { GraphicsLabels } from './labels';
export {
  defaultRenderers,
  type ItemRenderers,
  type ShapeViewProps,
} from './shape-renderers';
export { ConnectorView } from './shapes/connector';
export { EllipseView } from './shapes/ellipse';
export { RectangleView } from './shapes/rectangle';
export { TextView } from './shapes/text';

import {
  resolvedShape,
  roots,
  type SceneOverrides,
  shapeProjection,
  worldMatrix,
} from '../core/scene';

/** How far from a connector's endpoint a finger still takes it, on screen. */
const TOUCH_ENDPOINT_REACH = 16;

const NOTHING: ReadonlySet<string> = new Set();
const NO_BOX = { width: 0, height: 0 };

const CONNECTOR_ENDS = ['start', 'end'] as const;

type ConnectorEndProps = {
  end: 'start' | 'end';
  connectorId: string;
  point: Point;
};

/** One end of the selected connector, to drag onto another shape. */
function ConnectorEndHandle(props: ConnectorEndProps & { label: string }) {
  return (
    <circle
      data-graphics-connector-end={props.end}
      data-graphics-connector-id={props.connectorId}
      aria-label={props.label}
      role="img"
      cx={props.point.x}
      cy={props.point.y}
      r="6"
      fill="white"
      stroke={SELECTION_COLOR}
      style={{ 'pointer-events': 'all', cursor: 'grab' }}
    />
  );
}

/** The wider, unseen target a finger takes a connector's end by. */
function ConnectorEndTarget(props: ConnectorEndProps) {
  return (
    <circle
      data-graphics-connector-end={props.end}
      data-graphics-connector-id={props.connectorId}
      data-graphics-connector-reach=""
      cx={props.point.x}
      cy={props.point.y}
      r={TOUCH_ENDPOINT_REACH}
      fill="transparent"
      style={{ 'pointer-events': 'all', cursor: 'grab' }}
    />
  );
}

export function createGraphicsProjection(editor: GraphicsEditor) {
  const [camera, setCamera] = createSignal(editor.getCamera());
  // What every drawn item reads has a signal of its own, so that the many
  // camera and session changes of one gesture do not reach items they leave
  // as they are.
  const [scale, setScale] = createSignal(editor.getCamera().scale);
  const [gestureDocument, setGestureDocument] = createSignal(
    editor.getSession().transform?.document
  );
  const [moving, setMoving] = createSignal(
    editor.getSession().transform?.kind === 'move'
  );
  const [snapshot, setSnapshot] = createSignal(editor.document);
  const [session, setSession] = createSignal(editor.getSession());
  const [preview, setPreview] = createSignal(editor.getPreview());
  onCleanup(
    editor.subscribeCamera((next) =>
      batch(() => {
        setCamera(next);
        setScale(next.scale);
      })
    )
  );
  onCleanup(editor.subscribeDocument(setSnapshot));
  onCleanup(
    editor.subscribeSession((next) =>
      batch(() => {
        setSession(next);
        setGestureDocument(next.transform?.document);
        setMoving(next.transform?.kind === 'move');
      })
    )
  );
  onCleanup(editor.subscribePreview(setPreview));
  /** The current snapshot, read as a value. An edit replaces only the items it
   * changes, so a memo over one item keeps its identity. */
  const document: GraphicsDocument = {
    get rootId() {
      return snapshot().rootId;
    },
    get surface() {
      return snapshot().surface;
    },
    get items() {
      return snapshot().items;
    },
  };
  return {
    camera,
    scale,
    document,
    snapshot,
    session,
    gestureDocument,
    moving,
    preview,
  };
}
/** Scene paint order is independent of DOM containment; nodes retain keyed mounts. */
export function GraphicsSurface(props: {
  editor: GraphicsEditor;
  renderers?: Partial<ItemRenderers>;
  gridColor?: string;
  class?: string;
  input?: GraphicsInputOptions;
  image?: { src: string; alt: string };
  children?: JSX.Element;
  hideSelection?: boolean;
  /** The surface's spoken words, in the app's language. */
  labels?: GraphicsLabels;
  /** Allow interactive shape content to receive clicks through the selection box. */
  selectionHitArea?: 'bounds' | 'shapes';
  /** Optional browser feature controls, disposed with the actual viewport. */
  attachControls?: (element: HTMLElement) => () => void;
  /** A feature-owned draft scene. It never replaces the editor document/history. */
  documentPreview?: GraphicsDocument;
  /**
   * Keep only the part of a large scene around the view in the page. A host
   * that reads or captures the drawn items leaves this off.
   */
  drawVisible?: boolean;
}) {
  const labels = () => props.labels ?? DEFAULT_GRAPHICS_LABELS;
  const projection = createGraphicsProjection(props.editor);
  const [hover, setHover] = createSignal<GraphicsHover>();
  const [size, setSize] = createSignal<ViewSize>();
  let viewport!: HTMLDivElement;
  onMount(() => {
    if (props.drawVisible) {
      const measure = () => {
        const { clientWidth: width, clientHeight: height } = viewport;
        if (width && height) setSize({ width, height });
      };
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      onCleanup(() => observer.disconnect());
    }
    onCleanup(
      attachCameraControls(viewport, props.editor, {
        ...props.input,
        onHover: (next) => {
          setHover(next);
          props.input?.onHover?.(next);
        },
      })
    );
    if (props.attachControls) onCleanup(props.attachControls(viewport));
  });
  const scene = createMemo(
    () =>
      props.documentPreview ??
      projection.gestureDocument() ??
      projection.snapshot()
  );
  const emptyOverrides: SceneOverrides = Object.freeze({});
  const overrides = createMemo(
    () => projection.session().transform?.nodes ?? emptyOverrides
  );
  // A surface that leaves one finger to the page lets it pan and scroll on;
  // otherwise every touch is the canvas's.
  const yieldsToPage = () => props.input?.yieldToPage?.();
  const touchAction = () => (yieldsToPage() ? 'pan-x pan-y' : 'none');
  const overscroll = () => (yieldsToPage() ? 'auto' : 'contain');
  const selected = createMemo(
    () => roots(scene(), projection.session().selectedIds),
    undefined,
    {
      equals: (a, b) =>
        a.length === b.length && a.every((id, i) => id === b[i]),
    }
  );
  const selectedShapes = createMemo(() =>
    selectedShapeIds(scene(), selected())
  );
  const moving = projection.moving;
  const isSelectedShape = createSelector(
    createMemo(() => new Set(selectedShapes())),
    (id: string, ids) => ids.has(id)
  );
  // What a move takes along as it is only gets an offset; drawing hundreds of
  // shapes and connectors again on every frame would not keep up with a hand.
  const carried = createMemo(() =>
    moving() ? carriedShapes(scene(), new Set(selectedShapes())) : NOTHING
  );
  const isCarried = createSelector(carried, (id: string, ids) => ids.has(id));
  // Every selected root receives the same world-space translation. Keep the
  // flat paint order, including unselected shapes between moving ones.
  const moveOffset = createMemo(() => {
    const id = selected()[0];
    if (!moving() || !id) return { x: 0, y: 0 };
    const base = worldMatrix(scene(), id);
    const next = worldMatrix(scene(), id, overrides());
    return { x: next[4] - base[4], y: next[5] - base[5] };
  });
  const mounts = createSceneMounts({
    enabled: () => !!props.drawVisible,
    scene,
    overrides,
    moved: () => (moving() ? moveOffset() : undefined),
    camera: projection.camera,
    size,
  });
  const isTransformed = createSelector(mounts.transformed, (id: string, ids) =>
    ids.has(id)
  );
  const moveElements = new Map<string, HTMLElement>();
  let translatedElements = new Set<HTMLElement>();
  const registerMoveElement = (id: string, element: HTMLElement) => {
    moveElements.set(id, element);
    untrack(() => {
      if (carried().has(id)) {
        const offset = moveOffset();
        element.style.translate = `${offset.x}px ${offset.y}px`;
        translatedElements.add(element);
      }
    });
    onCleanup(() => {
      if (moveElements.get(id) === element) moveElements.delete(id);
      translatedElements.delete(element);
    });
  };
  // Update only the moving wrappers. Inherited CSS variables would
  // invalidate styles throughout the scene, including every embedded subtree.
  createRenderEffect(() => {
    const offset = moveOffset();
    const translate = `${offset.x}px ${offset.y}px`;
    const next = new Set<HTMLElement>();
    for (const id of carried()) {
      const element = moveElements.get(id);
      if (!element) continue;
      element.style.translate = translate;
      next.add(element);
    }
    for (const element of translatedElements) {
      if (!next.has(element)) element.style.removeProperty('translate');
    }
    translatedElements = next;
  });
  const hoveredShapes = createMemo(() => {
    const pointer = hover();
    if (
      !pointer ||
      props.input?.tool?.() !== 'select' ||
      projection.session().transform ||
      projection.session().box ||
      projection.preview()
    )
      return [];
    const camera = projection.camera();
    const id = selectionTarget(
      projection.snapshot(),
      projection.session().selectedIds,
      screenToWorld(camera, pointer.point),
      { ...pointer, tolerance: 3 / camera.scale }
    );
    return id ? selectedShapeIds(projection.snapshot(), [id]) : [];
  });
  const indicatedShapes = createMemo(() => [
    ...new Set([...selectedShapes(), ...hoveredShapes()]),
  ]);
  const singleConnector = () => {
    if (selected().length !== 1) return;
    const item = resolvedShape(scene(), selected()[0]!, overrides());
    return item?.type === 'connector' ? item : undefined;
  };
  const frame = createMemo(() =>
    projection.session().transform
      ? undefined
      : selectionFrame(scene(), selected())
  );
  const radiusRectangle = () => {
    const gesture = projection.session().transform;
    if (
      // Sitting inside each corner, they would take a finger meant to resize.
      props.input?.touchHandles ||
      selected().length !== 1 ||
      props.input?.tool?.() !== 'select' ||
      props.input?.suspended?.() ||
      (gesture && gesture.kind !== 'radius')
    )
      return;
    const item = overrides()[selected()[0]!] ?? scene().items[selected()[0]!];
    return item?.type === 'rectangle' ? item : undefined;
  };
  const screen = (p: Point) => worldToScreen(projection.camera(), p);
  const outline = (id: string) =>
    selectionFrame(scene(), [id], overrides())?.corners.map(screen) ?? [];
  const pointsAttribute = (points: readonly Point[]) =>
    points.map((p) => `${p.x},${p.y}`).join(' ');
  const handleCorners = () => {
    if (projection.session().transform) return [];
    return frame()?.corners.map(screen) ?? [];
  };
  const edgeSegment = (index: number) => {
    const points = handleCorners();
    if (points.length !== 4) return undefined;
    return { start: points[index]!, end: points[(index + 1) % 4]! };
  };
  const rotationHandle = () =>
    rotationKnobPoint(
      handleCorners(),
      selected().length === 1 && isShape(scene().items[selected()[0]!]),
      rotationKnobOffset(props.input?.touchHandles)
    );
  const renderers = { ...defaultRenderers, ...props.renderers };
  const previewItem = (): ShapeItem | undefined => {
    if (!projection.preview()) return undefined;
    return props.editor.getDrawingPreview(
      props.input?.appearance?.() ?? {
        fill: 'transparent',
        stroke: '#e53935',
      }
    );
  };
  return (
    <div
      ref={viewport}
      class={props.class}
      data-graphics-pending={mounts.pending() ? '' : undefined}
      tabIndex={0}
      role="region"
      aria-label={labels().canvas}
      data-graphics-canvas=""
      style={{
        position: 'relative',
        isolation: 'isolate',
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        'touch-action': touchAction(),
        'overscroll-behavior': overscroll(),
        'user-select': 'none',
        cursor: isShapeKind(props.input?.tool?.())
          ? 'crosshair'
          : props.input?.tool?.() === 'pan'
            ? 'grab'
            : undefined,
      }}
    >
      <DotGrid
        camera={projection.camera()}
        color={props.gridColor ?? 'currentColor'}
      />
      <div
        style={{
          position: 'absolute',
          top: '0',
          left: '0',
          'transform-origin': '0 0',
          'pointer-events': 'none',
          'z-index': 0,
          transform: `translate(${projection.camera().x}px, ${projection.camera().y}px) scale(${projection.camera().scale})`,
        }}
      >
        <Show when={scene().surface}>
          {(surface) => (
            <Show when={props.image}>
              {(image) => (
                <img
                  src={image().src}
                  alt={image().alt}
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: '0',
                    top: '0',
                    width: `${surface().width}px`,
                    height: `${surface().height}px`,
                    'max-width': 'none',
                    'pointer-events': 'none',
                  }}
                />
              )}
            </Show>
          )}
        </Show>
        <For each={mounts.ids()}>
          {(id) => {
            const initial = scene().items[id];
            if (!isShape(initial)) return null;
            const textVisible = mounts.createTextVisible(id);
            const ownOverrides = () =>
              isTransformed(id) ? overrides() : emptyOverrides;
            const shapeOverrides = () =>
              isCarried(id) ? emptyOverrides : ownOverrides();
            const item = createMemo(
              () => resolvedShape(scene(), id, shapeOverrides()) ?? initial
            );
            const world = createMemo(
              () => worldMatrix(scene(), id, shapeOverrides()),
              undefined,
              {
                equals: (a, b) =>
                  a.length === b.length &&
                  a.every((value, i) => value === b[i]),
              }
            );
            const boundConnector = () => {
              const shape = item();
              return (
                shape.type === 'connector' &&
                !!(shape.geometry.start.binding || shape.geometry.end.binding)
              );
            };
            const renderedItem = createMemo(() => {
              const shape = item();
              return shape.type === 'connector' && boundConnector()
                ? connectorWorldView(shape, world())
                : shape;
            });
            const view = createShapeView(renderedItem, () =>
              boundConnector()
                ? renderedItem().transform
                : (resolvedShape(scene(), id, ownOverrides()) ?? initial)
                    .transform
            );
            // A connector draws outside its box, whose size would only make the
            // whole scene lay out again each time an end moves.
            const box = () =>
              view.type === 'connector'
                ? NO_BOX
                : shapeDefinition(view.type).bounds(view);
            // Not a memo: few shapes read it, and a zoom must not reach the rest.
            const scale = () =>
              projection.scale() *
              (boundConnector() ? 1 : Math.hypot(world()[0], world()[1]));
            return (
              <div
                ref={(element) => registerMoveElement(id, element)}
                data-graphics-item={id}
                style={{
                  position: 'absolute',
                  left: '0',
                  top: '0',
                  width: `${box().width}px`,
                  height: `${box().height}px`,
                  // What changes inside one shape lays out that shape alone.
                  contain: 'layout size',
                  'transform-origin': '0 0',
                  isolation: 'isolate',
                  transform: cssMatrix(boundConnector() ? IDENTITY : world()),
                  'pointer-events': 'auto',
                }}
              >
                <TextVisibleContext.Provider value={textVisible}>
                  <ShapeView
                    renderers={renderers}
                    item={view}
                    scale={scale()}
                  />
                </TextVisibleContext.Provider>
              </div>
            );
          }}
        </For>
        <Show when={previewItem()}>
          {(item) => (
            <div
              data-graphics-preview
              style={{
                position: 'absolute',
                left: '0',
                top: '0',
                transform: cssMatrix(item().transform),
                'transform-origin': '0 0',
                width: `${shapeDefinition(item().type).bounds(item()).width}px`,
                height: `${shapeDefinition(item().type).bounds(item()).height}px`,
                'pointer-events': 'none',
              }}
            >
              <ShapeView
                renderers={renderers}
                item={item()}
                scale={projection.camera().scale}
                preview
              />
            </div>
          )}
        </Show>
      </div>
      <svg
        aria-label={labels().selection}
        style={{
          position: 'absolute',
          'z-index': 1,
          inset: '0',
          width: '100%',
          height: '100%',
          'pointer-events': 'none',
          overflow: 'visible',
        }}
      >
        <Show when={!props.hideSelection && props.input?.tool?.() === 'select'}>
          <g
            transform={cssMatrix([
              projection.scale(),
              0,
              0,
              projection.scale(),
              projection.camera().x,
              projection.camera().y,
            ])}
          >
            <For each={projection.session().transform?.snapGuides}>
              {(guide) => (
                <line
                  data-graphics-snap-guide={guide.axis}
                  x1={guide.axis === 'x' ? guide.value : guide.start}
                  y1={guide.axis === 'y' ? guide.value : guide.start}
                  x2={guide.axis === 'x' ? guide.value : guide.end}
                  y2={guide.axis === 'y' ? guide.value : guide.end}
                  stroke={SELECTION_COLOR}
                  stroke-width="1"
                  stroke-dasharray="4 3"
                  vector-effect="non-scaling-stroke"
                />
              )}
            </For>
            {/* The outlines move as one. A connector that bends instead takes
                the offset back. */}
            <g
              style={{
                translate: moving()
                  ? `${moveOffset().x}px ${moveOffset().y}px`
                  : undefined,
              }}
            >
              <For each={indicatedShapes()}>
                {(id) => {
                  const initial = scene().items[id];
                  if (!isShape(initial)) return null;
                  const projection = createMemo(() =>
                    shapeProjection(
                      scene(),
                      id,
                      isCarried(id) ? emptyOverrides : overrides()
                    )
                  );
                  const transform = createMemo(
                    () => {
                      const { transform } = projection();
                      if (!moving() || isCarried(id)) return transform;
                      const { x, y } = moveOffset();
                      return multiply(translation(-x, -y), transform);
                    },
                    undefined,
                    {
                      equals: (a, b) => a.every((value, i) => value === b[i]),
                    }
                  );
                  const view = createShapeView(
                    () => projection().item ?? initial
                  );
                  return (
                    <ShapeSelectionOutline
                      item={view}
                      transform={transform()}
                      color={SELECTION_COLOR}
                      hovered={!isSelectedShape(id)}
                    />
                  );
                }}
              </For>
            </g>
          </g>
          <Show
            when={
              props.input?.editing !== false &&
              !projection.session().transform &&
              singleConnector()
            }
          >
            {(item) => {
              const point = (end: 'start' | 'end') =>
                screen(
                  transformPoint(
                    worldMatrix(scene(), item().id, overrides()),
                    item().geometry[end].point
                  )
                );
              return (
                <>
                  {/* Both targets go under both drawn ends: on a short
                      connector one end's target would cover the other end. */}
                  <Show when={props.input?.touchHandles}>
                    <For each={CONNECTOR_ENDS}>
                      {(end) => (
                        <ConnectorEndTarget
                          end={end}
                          connectorId={item().id}
                          point={point(end)}
                        />
                      )}
                    </For>
                  </Show>
                  <For each={CONNECTOR_ENDS}>
                    {(end) => (
                      <ConnectorEndHandle
                        end={end}
                        label={labels().connectorEnd(end)}
                        connectorId={item().id}
                        point={point(end)}
                      />
                    )}
                  </For>
                </>
              );
            }}
          </Show>
          <For
            each={selected().filter((id) => {
              const item = overrides()[id] ?? scene().items[id];
              if (!isShape(item) || item.type === 'connector') return false;
              // Every selected shape already has a geometry outline. Only a
              // single curved shape needs an additional box while transforming.
              return (
                selected().length === 1 &&
                !!projection.session().transform &&
                (item.type === 'ellipse' ||
                  item.type === 'pencil' ||
                  (item.type === 'rectangle' && !!item.appearance.cornerRadius))
              );
            })}
          >
            {(id) => (
              <polygon
                points={pointsAttribute(outline(id))}
                fill="none"
                stroke={SELECTION_COLOR}
                stroke-width="1"
              />
            )}
          </For>
          <Show
            when={
              !projection.session().transform && !singleConnector() && frame()
            }
          >
            {(selection) => (
              <polygon
                data-graphics-selection-bounds
                stroke-dasharray={
                  selected().length > 1 ||
                  scene().items[selected()[0]!]?.type === 'group'
                    ? '3 3'
                    : undefined
                }
                points={pointsAttribute(selection().corners.map(screen))}
                fill="transparent"
                stroke={SELECTION_COLOR}
                stroke-width="1"
                style={{
                  'pointer-events':
                    props.selectionHitArea === 'shapes' ? 'none' : 'all',
                  cursor: props.input?.editing === false ? 'default' : 'move',
                }}
              />
            )}
          </Show>
          <Show when={props.input?.editing !== false && !singleConnector()}>
            {/* Screen-space hit strips; corners are painted afterward and win overlaps. */}
            <For each={resizeHandles.filter(isResizeEdge)}>
              {(handle, index) => (
                <Show when={edgeSegment(index())}>
                  {(edge) => (
                    <line
                      data-graphics-handle={handle}
                      role="img"
                      aria-label={labels().resize(handle)}
                      x1={edge().start.x}
                      y1={edge().start.y}
                      x2={edge().end.x}
                      y2={edge().end.y}
                      stroke="transparent"
                      stroke-width="10"
                      style={{
                        'pointer-events': 'stroke',
                        cursor: resizeCursor(handle, frame()),
                      }}
                    />
                  )}
                </Show>
              )}
            </For>
            <For each={resizeHandles.filter((handle) => !isResizeEdge(handle))}>
              {(handle, index) => (
                <Show when={handleCorners()[index()]}>
                  {(point) => (
                    <rect
                      data-graphics-handle={handle}
                      role="img"
                      aria-label={labels().resize(handle)}
                      x={point().x - 5}
                      y={point().y - 5}
                      width="10"
                      height="10"
                      rx="0"
                      fill="white"
                      stroke={SELECTION_COLOR}
                      style={{
                        'pointer-events': 'all',
                        cursor: resizeCursor(handle, frame()),
                      }}
                    />
                  )}
                </Show>
              )}
            </For>
            <Show when={rotationHandle()}>
              {(handle) => (
                <circle
                  data-graphics-handle="rotate"
                  role="img"
                  aria-label={labels().rotate}
                  cx={handle().x}
                  cy={handle().y}
                  r="6"
                  fill="white"
                  stroke={SELECTION_COLOR}
                  style={{ 'pointer-events': 'all', cursor: 'grab' }}
                />
              )}
            </Show>
          </Show>
          <Show when={props.input?.editing !== false && radiusRectangle()}>
            {(item) => (
              <RadiusHandles
                labels={labels()}
                item={item()}
                transform={worldMatrix(scene(), item().id, overrides())}
                camera={projection.camera()}
                active={(() => {
                  const handle = projection.session().transform?.handle;
                  return isRadiusHandle(handle) ? handle : undefined;
                })()}
              />
            )}
          </Show>
        </Show>
        <Show when={projection.session().box}>
          {(box) => (
            <polygon
              data-graphics-selection-box
              points={pointsAttribute(corners(box()).map(screen))}
              fill={SELECTION_FILL}
              stroke={SELECTION_COLOR}
            />
          )}
        </Show>
      </svg>
      {props.children}
    </div>
  );
}
