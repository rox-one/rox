import { For } from 'solid-js';
import { FOOTER_LINKS, isExternal } from '../core/site-links';
import { SiteLogo } from './SiteLogo';
import { ThemeToggle } from './ThemeToggle';
import './site-footer.css';

/** Closes every page of the website: a few links and the theme. */
export function SiteFooter() {
  return (
    <footer class="rx rx-footer" lang="ru">
      <div class="rx-footer-inner">
        <div class="rx-footer-top">
          <SiteLogo />
          <p>Универсальное пространство для тебя, агентов и твоей команды</p>
        </div>
        <div class="rx-footer-end">
          <nav aria-label="Ссылки в подвале">
            <For each={FOOTER_LINKS}>
              {(link) => (
                <a
                  href={link.href}
                  target={isExternal(link.href) ? '_blank' : undefined}
                  rel={
                    isExternal(link.href) ? 'noopener noreferrer' : undefined
                  }
                >
                  {link.title}
                </a>
              )}
            </For>
          </nav>
          <div class="rx-footer-note">
            <span>© {new Date().getFullYear()} Rox</span>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}
