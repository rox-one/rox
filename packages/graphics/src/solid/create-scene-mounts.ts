import {
  type Accessor,
  batch,
  createMemo,
  createRenderEffect,
  createSignal,
  on,
  onCleanup,
  untrack,
} from 'solid-js';
import type {
  Bounds,
  Camera,
  GraphicsDocument,
  Point,
  ShapeKind,
} from '../core/model';
import { drawableIds, placedShapes, type SceneOverrides } from '../core/scene';
import {
  drawnWindow,
  overlaps,
  shapesToDraw,
  transformedShapes,
  type ViewSize,
  viewBounds,
} from '../core/visible-scene';

/** Scenes of up to this many shapes are drawn whole. */
const LARGE_SCENE = 300;
/** Time one frame may spend on drawing shapes that came into reach. */
const FRAME_BUDGET_MS = 8;
/** The same while a board opens and there is nothing yet to keep moving. */
const OPENING_BUDGET_MS = 24;
/** How much is handled between two looks at the clock. Each look costs a walk
 * over the list of drawn shapes, so what is cheap goes many at a time. */
const CHUNK = 64;
/** How many times a move across the view looks again at what came into reach.
 * The window reaches half a view past it, so nothing is missing in between. */
const MOVE_STEPS = 8;
/** A zoom is over once the scale has stayed the same for this long. Until then
 * nothing is removed: it often comes back with the next turn of the wheel, and
 * to remove it costs as much as to draw. */
const ZOOM_REST_MS = 150;
/** Text appears and goes at steps of a quarter of a doubling of the scale. */
const SCALE_STEPS = 4;

/** Items that hold state of their own (a playing video, an open document)
 * stay once they were drawn. */
const KEPT_KINDS: ReadonlySet<ShapeKind> = new Set([
  'image',
  'video',
  'document',
  'artifact',
]);
const NO_SHAPES: ReadonlySet<string> = new Set();

type Change = Readonly<{ id: string; drawn: boolean; text: boolean }>;

/** What a change takes, next to drawing a shape without its text. */
function weight({ drawn, text }: Change) {
  if (!drawn) return 0.5;
  return text ? 4 : 1;
}

/**
 * Which shapes of a large scene are in the page. Those near the view are drawn,
 * the ones in the view first and a few per frame, so neither opening a board
 * nor moving over it waits for all of it.
 */
export function createSceneMounts(options: {
  enabled: Accessor<boolean>;
  scene: Accessor<GraphicsDocument>;
  overrides: Accessor<SceneOverrides>;
  /** How far the gesture in hand has moved the selection, if it only moves it. */
  moved: Accessor<Point | undefined>;
  camera: Accessor<Camera>;
  size: Accessor<ViewSize | undefined>;
}) {
  const { scene, camera } = options;
  const partial = createMemo(
    () => options.enabled() && drawableIds(scene()).length > LARGE_SCENE
  );
  const transformedIds = createMemo(
    () => Object.keys(options.overrides()),
    undefined,
    {
      equals: (a, b) =>
        a.length === b.length && a.every((id, i) => id === b[i]),
    }
  );
  const transformed = createMemo(() => {
    const ids = transformedIds();
    return ids.length ? transformedShapes(scene(), ids) : NO_SHAPES;
  });

  const moveStep = createMemo(() => {
    const moved = options.moved();
    const size = options.size();
    if (!moved || !size) return undefined;
    const step =
      Math.min(size.width, size.height) / MOVE_STEPS / camera().scale;
    return `${Math.round(moved.x / step)} ${Math.round(moved.y / step)}`;
  });
  const placedOverrides = createMemo(() =>
    moveStep() === undefined ? options.overrides() : untrack(options.overrides)
  );

  const window = createMemo<Bounds | undefined>((previous) => {
    const size = options.size();
    if (!partial() || !size) return undefined;
    return drawnWindow(viewBounds(camera(), size), previous);
  });
  const textScale = createMemo(
    () =>
      2 ** (Math.floor(Math.log2(camera().scale) * SCALE_STEPS) / SCALE_STEPS)
  );
  const wanted = createMemo(() => {
    const bounds = window();
    if (!bounds) return undefined;
    return shapesToDraw(scene(), bounds, textScale(), {
      overrides: transformed().size ? placedOverrides() : {},
      transformed: transformed(),
    });
  });

  /** The shapes of a large scene in the page, and whether their text is. */
  const drawn = new Map<string, boolean>();
  const [drawnChanged, setDrawnChanged] = createSignal(undefined, {
    equals: false,
  });
  const [pending, setPending] = createSignal(false);
  const rows = new Map<string, (text: boolean) => void>();

  let zooming: ReturnType<typeof setTimeout> | undefined;

  /** What is left to do, the most visible first. */
  const changes = (): Change[] => {
    const target = wanted();
    const size = options.size();
    if (!target || !size) return [];
    const view = viewBounds(camera(), size);
    const inView: Change[] = [],
      nearby: Change[] = [],
      gone: Change[] = [];
    for (const { id, bounds, padding } of placedShapes(scene())) {
      const text = target.get(id);
      if (text === undefined || drawn.get(id) === text) continue;
      const change = { id, drawn: true, text };
      const seen = overlaps(bounds, view, padding);
      // Text waits for the end of a zoom, but for the one there is to read.
      if (zooming !== undefined && drawn.has(id) && !(text && seen)) continue;
      (seen ? inView : nearby).push(change);
    }
    if (zooming !== undefined) return [...inView, ...nearby];
    for (const id of drawn.keys()) {
      if (target.has(id)) continue;
      const item = scene().items[id];
      const kept =
        item && item.type !== 'group' && item.type !== 'surface'
          ? KEPT_KINDS.has(item.type)
          : false;
      if (!kept) gone.push({ id, drawn: false, text: false });
    }
    return [...inView, ...gone, ...nearby];
  };

  const apply = (some: readonly Change[]) =>
    batch(() => {
      let mounted = false;
      for (const { id, drawn: draw, text } of some) {
        mounted ||= drawn.has(id) !== draw;
        if (draw) drawn.set(id, text);
        else drawn.delete(id);
        rows.get(id)?.(text);
      }
      if (mounted) setDrawnChanged();
    });

  let left: Change[] = [];
  let budget = OPENING_BUDGET_MS;
  let frame: number | undefined;
  let disposed = false;
  const drawSome = () => {
    if (disposed) return;
    const deadline = performance.now() + budget;
    let next = 0;
    while (next < left.length && performance.now() < deadline) {
      const start = next;
      for (let taken = 0; next < left.length && taken < CHUNK; next++)
        taken += weight(left[next]!);
      apply(left.slice(start, next));
    }
    left = left.slice(next);
    if (left.length && frame === undefined)
      frame = requestAnimationFrame(() => {
        frame = undefined;
        drawSome();
      });
    if (drawn.size && !left.length) budget = FRAME_BUDGET_MS;
    setPending(left.length > 0 || zooming !== undefined);
  };
  let planned = false;
  const plan = () => {
    if (planned) return;
    planned = true;
    setPending(true);
    // After the change that asked for it and before the next paint: a shape
    // drawn by hand must not blink, and the clock has to see the real cost.
    queueMicrotask(() => {
      planned = false;
      if (disposed) return;
      left = untrack(changes);
      drawSome();
    });
  };
  createRenderEffect(on(wanted, plan));
  const scale = createMemo(() => camera().scale);
  createRenderEffect(
    on(
      scale,
      () => {
        if (!drawn.size) return;
        clearTimeout(zooming);
        zooming = setTimeout(() => {
          zooming = undefined;
          plan();
        }, ZOOM_REST_MS);
      },
      { defer: true }
    )
  );
  onCleanup(() => {
    disposed = true;
    clearTimeout(zooming);
    if (frame !== undefined) cancelAnimationFrame(frame);
  });

  let wasPartial = false;
  const ids = createMemo<readonly string[]>((previous) => {
    const all = drawableIds(scene());
    drawnChanged();
    if (!partial()) {
      wasPartial = false;
      drawn.clear();
      return all;
    }
    if (!wasPartial) {
      // A scene that has just grown large starts from everything it had drawn.
      wasPartial = true;
      for (const id of previous) drawn.set(id, true);
    }
    return all.filter((id) => drawn.has(id));
  }, []);
  createRenderEffect(
    on(partial, (large) => {
      if (!large)
        batch(() => {
          for (const setText of rows.values()) setText(true);
        });
    })
  );
  return {
    ids,
    /** Whether shapes within reach are still being drawn. */
    pending: createMemo(() => partial() && (pending() || !window())),
    /** The shapes the gesture in hand draws elsewhere. */
    transformed,
    /** For one drawn shape: whether its text can be read. */
    createTextVisible(id: string): Accessor<boolean> {
      const [text, setText] = createSignal(drawn.get(id) ?? true);
      rows.set(id, setText);
      onCleanup(() => {
        if (rows.get(id) === setText) rows.delete(id);
      });
      return () => !partial() || text();
    },
  };
}
