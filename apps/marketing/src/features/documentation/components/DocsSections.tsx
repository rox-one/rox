import CaretDown from '@icon/system/regular/caret-down.svg';
import { For } from 'solid-js';
import { sections } from '../core/sections';
import { DocIcon } from './DocIcon';

/** The menu of the documentation. Every section is unfolded until the reader
    folds it. */
export function DocsSections(props: { current?: string }) {
  return (
    <For each={sections}>
      {(section) => (
        <details class="docs-section" open>
          <summary>
            <span>{section.title}</span>
            <CaretDown width="12" height="12" aria-hidden="true" />
          </summary>
          <For each={section.pages}>
            {(page) => (
              <a
                href={page.href}
                aria-current={page.slug === props.current ? 'page' : undefined}
              >
                <DocIcon name={page.icon} />
                {page.navTitle}
              </a>
            )}
          </For>
        </details>
      )}
    </For>
  );
}
