import { For, type JSX } from 'solid-js';
import { SiteIcon } from '../components/SiteIcon';
import type { SiteIconName } from '../core/site-links';
import { type Tone, toneOf } from '../core/tones';
import { loadAnime, onEngine } from './engines';
import './hero-threads.css';

/** Where a thread starts on a 1200 by 300 sheet and how it reaches the icon of
    the page in the middle, above the heading and never through it. */
const PLACES = [
  { x: 118, y: 62, d: 'M144 62C250 62 300 32 400 32L556 32' },
  { x: 1082, y: 62, d: 'M1056 62C950 62 900 32 800 32L644 32' },
  { x: 48, y: 214, d: 'M74 214C140 214 110 40 300 40L556 40' },
  { x: 1152, y: 214, d: 'M1126 214C1060 214 1090 40 900 40L644 40' },
];

/** What a thread starts from: a picture and its colour. */
export type ThreadEnd = { art: () => JSX.Element; tone: Tone };

export const iconEnd = (icon: SiteIconName): ThreadEnd => ({
  art: () => <SiteIcon name={icon} size={22} />,
  tone: toneOf(icon),
});

/**
 * The parts a page works with, tied to its icon: lines draw themselves from
 * the edges to the middle, then small lights travel along them. Decoration
 * for wide screens; the same parts are named below as links.
 */
export function HeroThreads(props: { ends: readonly ThreadEnd[] }) {
  let sheet!: HTMLDivElement;
  const threads = () =>
    PLACES.slice(0, props.ends.length).map((place, index) => ({
      ...place,
      ...props.ends[index],
    }));

  onEngine(loadAnime, ({ animate, createTimeline, stagger, svg }) => {
    if (getComputedStyle(sheet).display === 'none') return;
    const all = <T extends Element>(name: string) => [
      ...sheet.querySelectorAll<T>(name),
    ];
    const lines = all<SVGPathElement>(':scope > svg path');
    const ends = all<HTMLElement>('.rx-thread-end');
    const chip = sheet.parentElement?.querySelector('.rx-hero-chip');
    const intro = createTimeline({ defaults: { ease: 'outQuint' } })
      .add(ends, {
        scale: [0.4, 1],
        duration: 900,
        ease: 'outBack(1.8)',
        delay: stagger(70),
      })
      .add(
        svg.createDrawable(lines),
        {
          draw: ['0 0', '0 1'],
          duration: 1100,
          ease: 'inOutCubic',
          delay: stagger(90),
        },
        120
      );
    const lights = all<SVGCircleElement>(':scope > svg circle').map(
      (light, index) => {
        const { translateX, translateY } = svg.createMotionPath(lines[index]);
        return animate(light, {
          translateX,
          translateY,
          opacity: [
            { to: 1, duration: 240 },
            { to: 1, duration: 1500 },
            { to: 0, duration: 260 },
          ],
          duration: 2000,
          ease: 'inOutSine',
          delay: 1200 + index * 850,
          loop: true,
          loopDelay: 1500,
          onLoop: () => {
            if (!chip) return;
            animate(chip, {
              scale: [1.07, 1],
              duration: 700,
              ease: 'outElastic(1, .6)',
            });
            // A ring in the colour of the part the light came from.
            const { tone } = threads()[index];
            chip.animate(
              [
                {
                  outline: `2px solid var(--rx-${tone})`,
                  outlineOffset: '0px',
                },
                { outline: '2px solid transparent', outlineOffset: '16px' },
              ],
              { duration: 900, easing: 'ease-out' }
            );
          },
        });
      }
    );
    // Out of sight nothing needs to run.
    const observer = new IntersectionObserver(([entry]) => {
      for (const light of lights)
        entry?.isIntersecting ? light.play() : light.pause();
    });
    observer.observe(sheet);
    return () => {
      observer.disconnect();
      intro.cancel();
      for (const light of lights) light.cancel();
    };
  });

  return (
    <div ref={sheet} class="rx-threads" aria-hidden="true">
      <svg viewBox="0 0 1200 300" width="1200" height="300" aria-hidden="true">
        <For each={threads()}>
          {(thread) => (
            <g data-tone={thread.tone}>
              <path d={thread.d} />
              <circle r="3.5" />
            </g>
          )}
        </For>
      </svg>
      <For each={threads()}>
        {(thread) => (
          <span
            class="rx-thread-end"
            data-tone={thread.tone}
            style={{ left: `${thread.x}px`, top: `${thread.y}px` }}
          >
            {thread.art()}
          </span>
        )}
      </For>
    </div>
  );
}
