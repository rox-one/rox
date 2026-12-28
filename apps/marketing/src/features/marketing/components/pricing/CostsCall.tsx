import { For } from 'solid-js';
import { COMPARISON_TOOLS } from '../../core/pricing-comparison';
import { isCalm, loadSpring, onEngine } from '../../motion/engines';
import { RoxAppIcon } from '../RoxAppIcon';
import { AppLogo } from './AppLogo';
import './costs.css';

const SHOWN = ['superhuman', 'slack', 'notion', 'jira', 'hubspot', 'zoom'];
const APPS = COMPARISON_TOOLS.filter((tool) => SHOWN.includes(tool.id));

/** The way from the plans to the comparison: many programs move into one. */
export function CostsCall() {
  let card!: HTMLDivElement;
  onEngine(loadSpring, ({ animate, inView }) => {
    const apps = [...card.querySelectorAll<HTMLElement>('.rx-costs-app')];
    const rox = card.querySelector<HTMLElement>('.rx-costs-rox');
    // In their places the programs go out one by one, and Rox lights up.
    const handOver = (isTogether: boolean) => {
      apps.forEach((app, index) => {
        animate(
          app,
          { opacity: isTogether ? 0.22 : 1 },
          { duration: 0.34, delay: index * 0.09 }
        );
      });
      if (rox && isTogether)
        rox.animate(
          [
            { outline: '2px solid var(--tone)', outlineOffset: '0px' },
            { outline: '2px solid transparent', outlineOffset: '18px' },
          ],
          { duration: 900, delay: apps.length * 90, easing: 'ease-out' }
        );
    };
    const fly = (isTogether: boolean) =>
      apps.forEach((app, index) => {
        animate(
          app,
          isTogether
            ? { x: (apps.length - index) * 30, rotate: 0 }
            : { x: 0, rotate: index % 2 ? 5 : -5 },
          {
            type: 'spring',
            stiffness: 170,
            damping: 17,
            delay: (isTogether ? apps.length - index : index) * 0.035,
          }
        );
      });
    const gather = (isTogether: boolean) =>
      isCalm() ? handOver(isTogether) : fly(isTogether);
    const enter = () => gather(true);
    const leave = () => gather(false);
    card.addEventListener('pointerenter', enter);
    card.addEventListener('pointerleave', leave);
    // Without a pointer the programs come together once, when they are seen.
    let back: ReturnType<typeof setTimeout> | undefined;
    const stop = inView(
      card,
      () => {
        gather(true);
        back = setTimeout(leave, 1100);
      },
      { amount: 0.6 }
    );
    return () => {
      stop();
      clearTimeout(back);
      card.removeEventListener('pointerenter', enter);
      card.removeEventListener('pointerleave', leave);
    };
  });
  return (
    <section class="rx-section rx-spaced" aria-labelledby="costs">
      <div ref={card} class="rx-card rx-costs-call" data-tone="mail" data-rise>
        <div>
          <h2 id="costs">Сколько вы платите сейчас?</h2>
          <p>Отметьте программы команды и сравните с Rox</p>
          <a
            class="rx-button rx-button-big rx-button-line"
            href="/replace-apps"
          >
            Посчитать
          </a>
        </div>
        <div class="rx-costs-apps" aria-hidden="true">
          <For each={APPS}>
            {(app) => (
              <span class="rx-costs-app">
                <AppLogo id={app.id} name={app.name} />
              </span>
            )}
          </For>
          <span class="rx-costs-rox">
            <RoxAppIcon size={72} />
          </span>
        </div>
      </div>
    </section>
  );
}
