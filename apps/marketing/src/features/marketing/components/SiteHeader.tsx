import CaretDown from '@icon/system/regular/caret-down.svg';
import List from '@icon/system/regular/list.svg';
import SearchIcon from '@icon/system/regular/magnifying-glass.svg';
import Close from '@icon/system/regular/x.svg';
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  lazy,
  on,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import {
  HEADER_ITEMS,
  type HeaderMenu,
  LOGIN_PATH,
  type ProductLink,
} from '../core/site-links';
import { preloadTutorialPreview } from '../primitives/preloadTutorialPreview';
import { DemoBookingDialog } from './DemoBookingDialog';
import { SignupButton } from './SignupButton';
import { SiteIcon } from './SiteIcon';
import { SiteLogo } from './SiteLogo';
import './site-header.css';

const SiteSearchDialog = lazy(
  () => import('../../documentation/components/SiteSearchDialog')
);

/** Pointing at or focusing a page link fetches that page's hero frame early. */
function preloadLinkedPage(event: Event) {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a');
  if (link) preloadTutorialPreview(new URL(link.href).pathname);
}

/** The website's one header. Below 1080px its menu opens over the whole page. */
export function SiteHeader(props: {
  currentPath?: string;
  /** Draws the line under the header once the page is scrolled beneath it. */
  scrolled?: boolean;
}) {
  let header!: HTMLElement;
  let burger!: HTMLButtonElement;
  const navigationId = createUniqueId();
  const [menu, setMenu] = createSignal<string>();
  const [phoneOpen, setPhoneOpen] = createSignal(false);
  const [searching, setSearching] = createSignal(false);
  const closeAll = () => {
    setMenu(undefined);
    setPhoneOpen(false);
  };
  const isCurrent = (href: string) => {
    const path = props.currentPath?.replace(/\/$/, '');
    return path === href || path?.startsWith(`${href}/`) ? 'page' : undefined;
  };
  createEffect(on(() => props.currentPath, closeAll, { defer: true }));

  onMount(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.code !== 'KeyK') return;
      event.preventDefault();
      // A page can have opened the same search from a button of its own.
      if (document.querySelector('.rx-search-dialog')) return;
      closeAll();
      setSearching(true);
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.contains(event.target))
        closeAll();
    };
    // The open phone menu would stay on top of the page at a desktop width.
    const wide = window.matchMedia('(min-width: 1080px)');
    wide.addEventListener('change', closeAll);
    window.addEventListener('keydown', shortcut);
    document.addEventListener('pointerdown', outside);
    onCleanup(() => {
      wide.removeEventListener('change', closeAll);
      window.removeEventListener('keydown', shortcut);
      document.removeEventListener('pointerdown', outside);
    });
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && (menu() || phoneOpen())) {
      event.preventDefault();
      const open = menu();
      if (open) {
        setMenu(undefined);
        header
          .querySelector<HTMLElement>(`[data-menu-trigger='${open}']`)
          ?.focus();
      } else {
        setPhoneOpen(false);
        burger.focus();
      }
      return;
    }
    if (event.key !== 'Tab' || !phoneOpen()) return;
    const focusable = Array.from(
      header.querySelectorAll<HTMLElement>('a, button')
    ).filter((node) => node.getClientRects().length > 0);
    const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
  };

  function MenuLink(link: { item: ProductLink }) {
    const text = () => (
      <>
        <SiteIcon name={link.item.icon} />
        <span>
          <span class="rx-menu-title">
            {link.item.title}
            <Show when={!link.item.href}>
              <span class="rx-soon">Скоро</span>
            </Show>
          </span>
          <small>{link.item.description}</small>
        </span>
      </>
    );
    return (
      <Show
        when={link.item.href}
        fallback={<div class="rx-menu-link">{text()}</div>}
      >
        {(href) => (
          <a
            class="rx-menu-link"
            href={href()}
            aria-current={isCurrent(href())}
          >
            {text()}
          </a>
        )}
      </Show>
    );
  }

  function MenuSection(section: HeaderMenu) {
    const panelId = createUniqueId();
    const open = () => menu() === section.id;
    return (
      <div class="rx-menu">
        <button
          type="button"
          class="rx-nav-item"
          data-menu-trigger={section.id}
          aria-expanded={open()}
          aria-controls={panelId}
          onClick={() => setMenu(open() ? undefined : section.id)}
        >
          {section.title}
          <CaretDown width="12" height="12" aria-hidden="true" />
        </button>
        {/* Hidden, not absent, so a crawler still finds every page link. */}
        <div
          id={panelId}
          class="rx-menu-panel"
          data-columns={section.groups.length}
          hidden={!open()}
        >
          <For each={section.groups}>
            {(group) => (
              <div>
                <Show when={section.groups.length > 1}>
                  <p class="rx-menu-heading">{group.title}</p>
                </Show>
                <For each={group.items}>
                  {(item) => <MenuLink item={item} />}
                </For>
              </div>
            )}
          </For>
        </div>
      </div>
    );
  }

  return (
    <header
      ref={header}
      class="rx rx-header"
      lang="ru"
      data-open={phoneOpen()}
      data-scrolled={props.scrolled || undefined}
      onKeyDown={onKeyDown}
      onFocusOut={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !header.contains(next)) closeAll();
      }}
    >
      <div class="rx-header-bar">
        <SiteLogo />
        <nav
          id={navigationId}
          class="rx-nav"
          aria-label="Основная навигация"
          onPointerOver={preloadLinkedPage}
          onFocusIn={preloadLinkedPage}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('a'))
              closeAll();
          }}
        >
          <For each={HEADER_ITEMS}>
            {(item) =>
              'groups' in item ? (
                <MenuSection {...item} />
              ) : (
                <a
                  class="rx-nav-item"
                  href={item.href}
                  aria-current={isCurrent(item.href)}
                >
                  {item.title}
                  <Show when={item.isNew}>
                    <span class="rx-new">New</span>
                  </Show>
                </a>
              )
            }
          </For>
          <a class="rx-nav-item rx-nav-login" href={LOGIN_PATH} target="_self">
            Войти
          </a>
        </nav>
        <div class="rx-header-actions">
          <button
            type="button"
            class="rx-icon-button"
            aria-label="Поиск по сайту"
            title="Поиск, Ctrl K"
            onClick={() => {
              closeAll();
              setSearching(true);
            }}
          >
            <SearchIcon width="16" height="16" aria-hidden="true" />
          </button>
          <SignupButton event="header" />
          <button
            ref={burger}
            type="button"
            class="rx-icon-button rx-burger"
            aria-label={phoneOpen() ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={phoneOpen()}
            aria-controls={navigationId}
            onClick={() => {
              const next = !phoneOpen();
              closeAll();
              setPhoneOpen(next);
            }}
          >
            <Show
              when={phoneOpen()}
              fallback={<List width="18" height="18" aria-hidden="true" />}
            >
              <Close width="18" height="18" aria-hidden="true" />
            </Show>
          </button>
        </div>
      </div>
      <DemoBookingDialog />
      <Show when={searching()}>
        <Suspense>
          <SiteSearchDialog onClose={() => setSearching(false)} />
        </Suspense>
      </Show>
    </header>
  );
}
