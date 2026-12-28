import { For } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';

const LINKED = [
  { icon: 'mail', kind: 'Письмо', title: 'Правки к договору' },
  { icon: 'task', kind: 'Задача', title: 'Согласовать правки' },
  { icon: 'call', kind: 'Звонок', title: 'Разбор правок' },
  { icon: 'doc', kind: 'Документ', title: 'Договор, версия 3' },
] as const;

const WAYS = [
  'M290 77h100a24 24 0 0 1 24 24v26',
  'M366 161H190a24 24 0 0 0-24 24v50',
  'M290 269h100a24 24 0 0 1 24 24v26',
] as const;

/** Four linked objects: a zigzag where it fits, one column where it does not. */
export function LinkedObjects() {
  return (
    <div
      class="rx-linked"
      role="img"
      aria-label="Письмо «Правки к договору» связано с задачей «Согласовать правки», задача со звонком «Разбор правок», звонок с документом «Договор, версия 3»."
    >
      <div class="rx-linked-board">
        <svg
          class="rx-linked-lines"
          width="656"
          height="436"
          viewBox="0 0 656 436"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path class="rx-linked-rail" d={WAYS.join('')} />
          <For each={WAYS}>
            {(way) => (
              <path class="rx-linked-way" d={way} stroke-dasharray="0 1000" />
            )}
          </For>
        </svg>
        <i class="rx-linked-dot" />
        <For each={LINKED}>
          {(item) => (
            <div class="rx-linked-item" data-kind={item.icon}>
              <SiteIcon name={item.icon} size={16} />
              <span>
                <small>{item.kind}</small>
                {item.title}
              </span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
