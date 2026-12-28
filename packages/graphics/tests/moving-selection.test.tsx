import { render } from 'solid-js/web';
import { afterEach, expect, it } from 'vitest';
import {
  createGraphicsEditor,
  createScene,
  IDENTITY,
  type ShapeItem,
  translation,
} from '../src/core';
import { carriedShapes } from '../src/core/connectors';
import { GraphicsSurface } from '../src/solid';

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

const appearance = { fill: 'transparent', stroke: 'black' };
const rectangle = (id: string, x: number): ShapeItem<'rectangle'> => ({
  id,
  type: 'rectangle',
  placement: { parentId: 'scene-root', sortKey: `a${id}V` },
  transform: translation(x, 0),
  geometry: { width: 100, height: 80 },
  appearance,
});
const connector = (
  id: string,
  from: string | undefined,
  to: string | undefined
): ShapeItem<'connector'> => {
  const end = (targetId: string | undefined, x: number) => ({
    point: { x, y: 200 },
    ...(targetId && { binding: { targetId, anchor: 'center' as const } }),
  });
  return {
    id,
    type: 'connector',
    placement: { parentId: 'scene-root', sortKey: `b${id}V` },
    transform: IDENTITY,
    geometry: {
      start: end(from, 0),
      end: end(to, 500),
      route: 'straight',
      startHead: 'none',
      endHead: 'arrow',
    },
    appearance,
  };
};
const SCENE = createScene([
  rectangle('1', 0),
  rectangle('2', 300),
  rectangle('3', 600),
  connector('inner', '1', '2'),
  connector('crossing', '2', '3'),
  connector('loose', '1', undefined),
]);

function setup() {
  const editor = createGraphicsEditor(SCENE);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = render(
    () => <GraphicsSurface editor={editor} input={{ tool: () => 'select' }} />,
    host
  );
  cleanups.push(() => {
    dispose();
    editor.dispose();
    host.remove();
  });
  const drawn = (id: string) => {
    const item = host.querySelector<HTMLElement>(
      `[data-graphics-item="${id}"]`
    );
    if (!item) throw new Error(`${id} is not drawn`);
    return {
      offset: item.style.translate,
      path: item.querySelector('path')?.getAttribute('d'),
    };
  };
  /** Where the outline ends up: its own place and the offset of them all. */
  const outlinePlace = (id: string) => {
    const element = host.querySelector<SVGGElement>(
      `[data-graphics-selection-outline="${id}"]`
    );
    const own = element?.getAttribute('transform')?.match(/-?[\d.]+/g);
    const shared = element?.parentElement?.style.translate.match(/-?[\d.]+/g);
    if (!own || !shared) throw new Error(`${id} has no moving outline`);
    return {
      x: Number(own[4]) + Number(shared[0]),
      y: Number(own[5]) + Number(shared[1]),
    };
  };
  return { editor, drawn, outlinePlace };
}

it('takes along the connectors whose both ends move', () => {
  const carried = (...moved: string[]) =>
    [...carriedShapes(SCENE, new Set(moved))].sort();
  expect(carried('1', '2')).toEqual(['1', '2', 'inner']);
  expect(carried('1')).toEqual(['1']);
  // An end bound to nothing moves with its connector, a bound one does not.
  expect(carried('1', 'loose')).toEqual(['1', 'loose']);
  expect(carried('loose')).toEqual([]);
});

it('offsets what moves as it is and bends the connectors across the edge', () => {
  const { editor, drawn } = setup();
  const before = { inner: drawn('inner'), crossing: drawn('crossing') };
  editor.selectMany(['1', '2']);
  editor.beginTransform('1', { x: 10, y: 10 });
  editor.updateTransform({ x: 50, y: 70 });

  expect(drawn('1').offset).toBe('40px 60px');
  expect(drawn('inner')).toEqual({ ...before.inner, offset: '40px 60px' });
  const crossing = drawn('crossing');
  expect(crossing.offset).toBe('');
  expect(crossing.path).not.toBe(before.crossing.path);

  editor.commitTransform();

  // The end of the gesture shows the same picture, without an offset.
  expect(drawn('1').offset).toBe('');
  expect(drawn('inner').offset).toBe('');
  expect(drawn('inner').path).not.toBe(before.inner.path);
  expect(drawn('crossing')).toEqual(crossing);
});

it('keeps every outline on its shape during a move', () => {
  const { editor, outlinePlace } = setup();
  editor.selectMany(['1', '2', 'crossing']);
  editor.beginTransform('1', { x: 10, y: 10 });
  editor.updateTransform({ x: 50, y: 70 });

  expect(outlinePlace('1')).toEqual({ x: 40, y: 60 });
  expect(outlinePlace('2')).toEqual({ x: 340, y: 60 });
  // A bound connector is drawn in the place of its ends, from the origin.
  expect(outlinePlace('crossing')).toEqual({ x: 0, y: 0 });
});
