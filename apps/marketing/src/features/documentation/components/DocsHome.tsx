import { For } from 'solid-js';
import { SiteIcon } from '../../marketing/components/SiteIcon';
import { OPEN } from '../../marketing/core/availability';
import { GITHUB_URL } from '../../marketing/core/site-links';
import { findPage, sections } from '../core/sections';
import { DocIcon } from './DocIcon';
import { SiteSearch } from './SiteSearch';

const FIRST_STEPS: readonly { slug: string; text: string }[] = [
  OPEN.imports
    ? { slug: 'switch-to-macro', text: 'Перенести почту, задачи и файлы' }
    : { slug: 'product/tasks', text: 'Записать дело и назначить исполнителя' },
  { slug: 'product/agents', text: 'Поручить работу и проверить результат' },
  { slug: 'product/email', text: 'Подключить ящик и разобрать входящие' },
  { slug: 'product/sharing', text: 'Кто и что увидит, когда вы делитесь' },
  { slug: 'account/teams', text: 'Пригласить людей и выбрать роли' },
  { slug: 'developers/sdk', text: 'Писать свои программы поверх Rox' },
];

/** The start page of the documentation: a question first, then every guide. */
export function DocsHome() {
  return (
    <main class="docs-home">
      <div class="docs-home-ask">
        <h1>Что хотите сделать?</h1>
        <SiteSearch
          label="Поиск по документации"
          placeholder="Например, как пригласить команду"
        />
      </div>
      <section>
        <h2>С чего начать</h2>
        <div class="docs-home-steps">
          <For each={FIRST_STEPS}>
            {(step) => (
              <a href={findPage(step.slug)?.href}>
                <DocIcon name={findPage(step.slug)?.icon ?? 'file'} size={18} />
                <span>
                  <strong>{findPage(step.slug)?.navTitle}</strong>
                  {step.text}
                </span>
              </a>
            )}
          </For>
        </div>
      </section>
      <section>
        <h2>Все разделы</h2>
        <div class="docs-directory">
          <For each={sections}>
            {(section) => (
              <div>
                <h3>{section.title}</h3>
                <ul>
                  <For each={section.pages}>
                    {(page) => (
                      <li>
                        <a href={page.href}>
                          <DocIcon name={page.icon} />
                          <span>
                            <strong>{page.navTitle}</strong>
                            <span>{page.description}</span>
                          </span>
                        </a>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            )}
          </For>
        </div>
      </section>
      <section>
        <h2>Не нашли ответ</h2>
        <div class="docs-home-steps">
          <a href="mailto:support@rox.one">
            <SiteIcon name="chat" size={18} />
            <span>
              <strong>Написать в поддержку</strong>
              support@rox.one
            </span>
          </a>
          <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer">
            <SiteIcon name="code" size={18} />
            <span>
              <strong>Сообщить об ошибке</strong>В открытом репозитории на
              GitHub
            </span>
          </a>
        </div>
      </section>
    </main>
  );
}
