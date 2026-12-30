import { createEffect, on } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createTaskLink, TaskPanel } from './ContractPanel';
import { CONTRACT_MAIL } from './contract';
import { createScene } from './createScene';
import { hint } from './hint';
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
    checkpoints: [0, TYPED.indexOf(','), TYPED.length],
  });
  const link = createTaskLink();
  createEffect(on(scene.step, link.dismiss, { defer: true }));
  const written = () => TYPED.slice(0, scene.step());
  return (
    <div
      class="rs-panel rs-doc"
      ref={scene.ref}
      data-contract-open={!!link.detail()}
    >
      <p class="rs-head">
        <span
          class="rs-title rs-text"
          ref={hint({
            icon: 'doc',
            title: 'План запуска',
            rows: [
              ['Создала', 'Лена'],
              ['Создан', '8 января, 11:20'],
              ['Изменён', 'только что'],
            ],
          })}
        >
          <SiteIcon name="doc" size={14} />
          План запуска
        </span>
        <span class="rs-stack">
          <Avatar person="lena" doing="редактирует документ" />
          <Avatar person="mark" doing="просматривает документ" />
          <AgentAvatar doing="Читает документ" />
        </span>
      </p>
      <h4>План запуска</h4>
      <p
        class="rs-doc-text rs-text"
        ref={hint({
          who: 'lena',
          title: 'Лена',
          online: true,
          note: 'Пишет этот абзац прямо сейчас',
        })}
      >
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
      <p
        class="rs-doc-text rs-text"
        ref={hint({
          who: 'mark',
          title: 'Марк',
          note: 'Изменил абзац сегодня в 10:15',
        })}
      >
        Задача{' '}
        <button
          type="button"
          class="rs-mention"
          onClick={(event) => link.open(event.currentTarget)}
          ref={hint(() => ({
            icon: 'task',
            title: CONTRACT_MAIL.task.title,
            note: `Задача ${CONTRACT_MAIL.task.id}`,
            rows: [
              ['Статус', link.contract.status()],
              ['Исполнитель', CONTRACT_MAIL.from],
              ['Срок', CONTRACT_MAIL.task.due],
            ],
          }))}
        >
          <SiteIcon name="task" size={12} />
          Согласовать правки · {link.contract.status()}
        </button>{' '}
        из{' '}
        <button
          type="button"
          class="rs-mention"
          onClick={(event) => link.open(event.currentTarget, true)}
        >
          письма от Марка
        </button>
        .
      </p>
      <ul class="rs-doc-list">
        <li
          class="rs-text"
          ref={hint({
            who: 'lena',
            title: 'Лена',
            note: 'Добавила вчера в 17:40',
          })}
        >
          Тексты согласованы
        </li>
        <li>
          <mark
            ref={hint({
              who: 'mark',
              title: 'Один комментарий',
              note: 'Марк, сегодня в 10:42',
            })}
          >
            Снимки выбрать до пятницы
          </mark>
        </li>
        <li
          class="rs-text"
          ref={hint({
            who: 'agent',
            title: 'Агент',
            note: 'Добавил сегодня в 10:20 по просьбе Лены',
          })}
        >
          Приглашения отправит агент
        </li>
      </ul>
      <p
        class="rs-comment"
        ref={hint({
          who: 'mark',
          title: 'Комментарий Марка',
          note: 'Сегодня, 13 января, 10:42',
          rows: [
            ['К тексту', 'Снимки выбрать до пятницы'],
            ['Обсуждение', 'открыто, ответов нет'],
          ],
        })}
      >
        <Avatar person="mark" doing="просматривает документ" />
        <span>Лучше до четверга, чтобы успеть проверить.</span>
      </p>
      <TaskPanel link={link} back="К документу" />
    </div>
  );
}
