import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { AgentAvatar, Avatar, PEOPLE } from './parts';

const TYPED = 'Запуск назначен на 14 января, после согласования договора.';
/** How long the finished phrase stays before it is written again. */
const PAUSE = 60;

/** Two people and an agent write in one document at the same time. */
export function DocumentScene() {
  const scene = createScene({
    steps: TYPED.length + PAUSE,
    rest: TYPED.length,
    interval: 70,
  });
  const written = () => TYPED.slice(0, scene.step());
  return (
    <div class="rs-panel rs-doc" ref={scene.ref}>
      <p class="rs-head">
        <SiteIcon name="doc" size={14} />
        План запуска
        <span class="rs-stack">
          <Avatar person="lena" />
          <Avatar person="mark" />
          <AgentAvatar />
        </span>
      </p>
      <h4>План запуска</h4>
      <p class="rs-doc-text">
        <span class="rx-sr-only">{TYPED}</span>
        <span aria-hidden="true">
          {written()}
          <span class="rs-caret" data-tone={PEOPLE.lena.tone}>
            <i>Лена</i>
          </span>
          {/* The rest of the phrase keeps the lines from jumping. */}
          <span class="rs-ghost">{TYPED.slice(scene.step())}</span>
        </span>
      </p>
      <p class="rs-doc-text">
        Правки ведёт{' '}
        <span class="rs-mention">
          <button type="button">
            <SiteIcon name="task" size={12} />
            Согласовать правки
          </button>
          <span class="rs-peek">
            <span class="rs-status" data-status="doing" />
            <b>Согласовать правки</b>
            <small>В работе, Марк, сегодня</small>
          </span>
        </span>
        , детали в письме от Марка.
      </p>
      <ul class="rs-doc-list">
        <li>Тексты согласованы</li>
        <li>
          <mark>Снимки выбрать до пятницы</mark>
        </li>
        <li>Приглашения отправит агент</li>
      </ul>
      <p class="rs-comment">
        <Avatar person="mark" />
        <span>Лучше до четверга, чтобы успеть проверить.</span>
      </p>
    </div>
  );
}
