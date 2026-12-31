import type { SiteIconName } from '../core/site-links';
import { type AnimeEngine, loadAnime, onEngine } from './engines';
import { GLYPHS } from './glyphs';
import './glyph.css';

/** Builds the movement of a drawing, stopped at its empty beginning. */
function compose(sheet: SVGSVGElement, name: SiteIconName, anime: AnimeEngine) {
  const time = anime.createTimeline({
    autoplay: false,
    defaults: { ease: 'outQuint' },
  });
  const parts = (part: string) => [
    ...sheet.querySelectorAll<SVGElement>(`.${part}`),
  ];
  GLYPHS[name].play({
    time,
    anime,
    parts,
    draw: (part, at = 0, gap = 0) => {
      time.add(
        anime.svg.createDrawable(parts(part)),
        {
          draw: ['0 0', '0 1'],
          duration: 620,
          delay: anime.stagger(gap),
          ease: 'inOutCubic',
        },
        at
      );
    },
    pop: (part, at = 0, gap = 0) => {
      time.add(
        parts(part),
        {
          scale: [0, 1],
          opacity: [0, 1],
          duration: 620,
          delay: anime.stagger(gap),
          ease: 'outBack(1.5)',
        },
        at
      );
    },
  });
  return time;
}

/**
 * A small moving drawing of what an icon stands for. It plays when it comes
 * into view and again when the pointer enters its card. It moves in place, so
 * it also plays for people who asked for less motion.
 */
export function Glyph(props: { name: SiteIconName }) {
  let sheet!: SVGSVGElement;
  onEngine(loadAnime, (anime) => {
    const { name } = props;
    let time: ReturnType<typeof compose> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (!entry.isIntersecting) {
          // Emptied only while nobody sees it: a drawing already on screen
          // starts over instead of vanishing first.
          if (!time && entry.boundingClientRect.top > window.innerHeight) {
            time = compose(sheet, name, anime);
            time.seek(0);
          }
          return;
        }
        observer.disconnect();
        time ??= compose(sheet, name, anime);
        time.play();
      },
      { threshold: 0.4 }
    );
    observer.observe(sheet);

    const card = sheet.closest('[data-glyph-card]');
    const replay = () => {
      if (time?.completed) time.restart();
    };
    card?.addEventListener('pointerenter', replay);
    // Paper shows the finished drawing, also one nobody has scrolled to.
    const finish = () => time?.complete();
    window.addEventListener('beforeprint', finish);
    return () => {
      observer.disconnect();
      card?.removeEventListener('pointerenter', replay);
      window.removeEventListener('beforeprint', finish);
      time?.cancel();
    };
  });
  return (
    <svg ref={sheet} class="rx-glyph" viewBox="0 0 240 112" aria-hidden="true">
      {GLYPHS[props.name].art()}
    </svg>
  );
}
