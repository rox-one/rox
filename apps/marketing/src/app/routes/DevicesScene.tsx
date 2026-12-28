import { For } from 'solid-js';
import { loadAnime, onEngine } from '../../features/marketing/motion/engines';
import './devices-scene.css';

const ROWS = [0, 1, 2, 3];

/**
 * The same list on a computer and on a phone: what is done on one is done on
 * the other a moment later. The drawing is complete without scripts.
 */
export function DevicesScene() {
  let sheet!: SVGSVGElement;
  onEngine(loadAnime, ({ createTimeline, stagger, svg }) => {
    const all = (name: string) => [...sheet.querySelectorAll<SVGElement>(name)];
    const [thread] = all('.thread');
    const compose = () => {
      const intro = createTimeline({ autoplay: false })
        .add(svg.createDrawable(all('.outline')), {
          draw: ['0 0', '0 1'],
          duration: 1300,
          delay: stagger(140),
          ease: 'inOutCubic',
        })
        .add(
          all('.row'),
          {
            opacity: [0, 1],
            translateX: [-14, 0],
            duration: 520,
            delay: stagger(60),
            ease: 'outQuint',
          },
          620
        );
      const { translateX, translateY } = svg.createMotionPath(thread);
      const loop = createTimeline({
        autoplay: false,
        loop: true,
        loopDelay: 700,
        defaults: { ease: 'outQuint' },
      });
      // Each row in turn: ticked here, carried over, ticked there.
      for (const row of ROWS) {
        const at = row * 1500;
        loop
          .add(
            all(`.here-${row}`),
            { scale: [0, 1], duration: 520, ease: 'outBack(2)' },
            at
          )
          .add(
            all('.light'),
            {
              translateX,
              translateY,
              opacity: [
                { from: 0, to: 1, duration: 120 },
                { to: 1, duration: 520 },
                { to: 0, duration: 160 },
              ],
              duration: 800,
              ease: 'inOutSine',
            },
            at + 260
          )
          .add(
            all(`.there-${row}`),
            { scale: [0, 1], duration: 520, ease: 'outBack(2)' },
            at + 980
          );
      }
      loop.add(
        all('.tick'),
        { scale: 0, duration: 360, delay: stagger(30) },
        '+=900'
      );
      intro.then(() => loop.play());
      return { intro, loop };
    };
    // Emptied early only while nobody sees it.
    const isBelow = sheet.getBoundingClientRect().top > window.innerHeight;
    let times = isBelow ? compose() : undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          times?.intro.pause();
          times?.loop.pause();
          return;
        }
        times ??= compose();
        (times.intro.completed ? times.loop : times.intro).play();
      },
      { threshold: 0.2 }
    );
    observer.observe(sheet);
    return () => {
      observer.disconnect();
      times?.intro.cancel();
      times?.loop.cancel();
    };
  });
  return (
    <svg
      ref={sheet}
      class="rx-devices"
      viewBox="0 0 900 380"
      aria-hidden="true"
    >
      <path
        class="outline"
        d="M170 44h400a18 18 0 0 1 18 18v240H152V62a18 18 0 0 1 18-18z"
      />
      <path
        class="outline"
        d="M96 302h548l-18 26a14 14 0 0 1-12 6H126a14 14 0 0 1-12-6z"
      />
      <path class="hair" d="M152 78h436" />
      <circle class="dot" cx="174" cy="61" r="4" />
      <circle class="dot" cx="188" cy="61" r="4" />
      <circle class="dot" cx="202" cy="61" r="4" />
      <rect class="bar" x="290" y="54" width="160" height="14" rx="7" />
      <rect class="bar side" x="172" y="100" width="64" height="8" rx="4" />
      <rect class="bar side" x="172" y="120" width="52" height="8" rx="4" />
      <rect class="bar side" x="172" y="140" width="58" height="8" rx="4" />
      <For each={ROWS}>
        {(row) => (
          <g class="row">
            <circle class="box" cx="280" cy={118 + row * 44} r="10" />
            <Tick class={`here-${row}`} x={280} y={118 + row * 44} />
            <rect
              class="bar"
              x="304"
              y={113 + row * 44}
              width={[170, 210, 140, 190][row]}
              height="10"
              rx="5"
            />
          </g>
        )}
      </For>
      <path class="thread" d="M588 172C640 172 640 130 688 130" />
      <circle class="light" r="5" />
      <rect class="outline" x="688" y="62" width="142" height="272" rx="26" />
      <rect class="bar" x="738" y="74" width="42" height="9" rx="4.5" />
      <For each={ROWS}>
        {(row) => (
          <g class="row">
            <circle class="box" cx="714" cy={120 + row * 44} r="9" />
            <Tick class={`there-${row}`} x={714} y={120 + row * 44} />
            <rect
              class="bar"
              x="732"
              y={116 + row * 44}
              width={[70, 80, 56, 74][row]}
              height="8"
              rx="4"
            />
          </g>
        )}
      </For>
    </svg>
  );
}

function Tick(props: { class: string; x: number; y: number }) {
  return (
    <g class={`tick ${props.class}`}>
      <circle cx={props.x} cy={props.y} r="10" />
      <path d={`M${props.x - 4.4} ${props.y + 0.4}l3 3.2 5.8-6.4`} />
    </g>
  );
}
