import Check from '@icon/system/regular/check.svg';
import Copy from '@icon/system/regular/clipboard.svg';
import { createSignal, For, onCleanup, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Fold, Pills } from './parts';

/** Every sample runs with the published package. */
const SAMPLES: readonly {
  id: string;
  title: string;
  about: string;
  code: string;
  results: readonly { icon: SiteIconName; title: string; note: string }[];
}[] = [
  {
    id: 'search',
    title: 'Поиск',
    about: 'Найти документы по слову',
    code: `import { Rox } from '@rox-one/sdk';

// ключ берётся из ROX_API_KEY
const rox = new Rox({});

for await (const hit of rox.documents.search('запуск')) {
  console.log(hit.webUrl());
}`,
    results: [
      { icon: 'doc', title: 'План запуска', note: 'документ' },
      { icon: 'doc', title: 'Вопросы к запуску', note: 'документ' },
    ],
  },
  {
    id: 'document',
    title: 'Документ',
    about: 'Создать документ и открыть команде',
    code: `const doc = await rox.documents.create({
  name: 'Итоги недели',
  markdown: '# Неделя 2\\n\\n- выпустили запуск',
});

// открыть команде
await doc.setTeamShare(true);`,
    results: [
      { icon: 'doc', title: 'Итоги недели', note: 'создан' },
      { icon: 'team', title: 'Доступ', note: 'вся команда' },
    ],
  },
  {
    id: 'event',
    title: 'Событие',
    about: 'Получать события, пока программа работает',
    code: `rox.events.on('message.posted', async ({ metadata }) => {
  console.log('Новое сообщение', metadata);
});

// слушать, пока программа работает
await rox.events.listen();`,
    results: [
      { icon: 'chat', title: 'Новое сообщение', note: 'канал «запуск»' },
      { icon: 'chat', title: 'Новое сообщение', note: 'канал «дизайн»' },
    ],
  },
];
const TOKEN =
  /(\/\/[^\n]*)|('[^'\n]*')|\b(import|from|const|await|for|of|new|async)\b|([\s\S])/g;

/** Splits a short sample into words, texts and notes with their colors. */
function tokens(code: string) {
  const parts: { kind: string; text: string }[] = [];
  for (const [text, note, string, key] of code.matchAll(TOKEN)) {
    const kind = note ? 'note' : string ? 'text' : key ? 'key' : '';
    const last = parts.at(-1);
    if (last && !kind && !last.kind) last.text += text;
    else parts.push({ kind, text });
  }
  return parts;
}
/** The code is there, then its two results come one after the other. */
const PHASES = 4;

/** Three short programs and what they return. */
export function CodeScene() {
  const scene = createScene({
    steps: SAMPLES.length * PHASES,
    rest: PHASES - 1,
    interval: 1300,
  });
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const sample = () =>
    SAMPLES[Math.floor(scene.step() / PHASES)] ?? SAMPLES[0]!;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sample().code);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(timer);
    timer = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div class="rs-panel rs-code" ref={scene.ref}>
      <div class="rs-head">
        <Pills
          label="Пример кода"
          options={SAMPLES}
          value={sample().id}
          onPick={(id) =>
            scene.go(
              SAMPLES.findIndex((item) => item.id === id) * PHASES + PHASES - 1
            )
          }
        />
        <button
          type="button"
          class="rs-copy"
          aria-label={copied() ? 'Скопировано' : 'Скопировать код'}
          onClick={copy}
          ref={hint(() => (copied() ? 'Скопировано' : 'Скопировать код'))}
        >
          <Show
            when={copied()}
            fallback={<Copy width="14" height="14" aria-hidden="true" />}
          >
            <Check width="14" height="14" aria-hidden="true" />
          </Show>
        </button>
      </div>
      {/* All samples share one cell, so switching never moves the page. */}
      <div class="rs-views">
        <For each={SAMPLES}>
          {(item) => (
            <div data-shown={sample().id === item.id}>
              <pre>
                <code>
                  <For each={tokens(item.code)}>
                    {(part) => <span data-kind={part.kind}>{part.text}</span>}
                  </For>
                </code>
              </pre>
              <For each={item.results}>
                {(result, place) => (
                  <Fold open={scene.step() % PHASES > place()}>
                    <p
                      class="rs-object"
                      ref={hint({
                        icon: result.icon,
                        title: result.title,
                        note: `Результат программы: ${result.note}`,
                      })}
                    >
                      <SiteIcon name={result.icon} size={14} />
                      <b>{result.title}</b>
                      <small>{result.note}</small>
                    </p>
                  </Fold>
                )}
              </For>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
