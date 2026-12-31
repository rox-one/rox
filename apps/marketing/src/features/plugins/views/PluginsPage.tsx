import IconSearch from '@phosphor/magnifying-glass.svg';
import { A, useLocation, useNavigate, useParams } from '@solidjs/router';
import {
  createEffect,
  createMemo,
  createRenderEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
  untrack,
} from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import '../../marketing/components/light-page.css';
import { Words } from '../../marketing/components/PageHeading';
import type { Tone } from '../../marketing/core/tones';
import {
  enterPage,
  flyFrom,
  glide,
  slideMark,
  washOnPress,
  washWhenSeen,
} from '../../marketing/motion/behaviours';
import {
  loadAnime,
  loadSpring,
  onEngine,
  type SpringEngine,
} from '../../marketing/motion/engines';
import {
  accessSummary,
  type Catalog,
  type CatalogFilter,
  type CatalogPackage,
  countPackages,
  formatUpdated,
  GROUPS,
  type GroupId,
  groupById,
  matchPackages,
  PACKAGE_TYPES,
  PLATFORMS,
  packagePath,
  packageSlug,
  parseFilter,
  REACHES,
  sortedPermissions,
} from '../core/catalog';
import published from '../data/catalog.json';
import '../../marketing/views/inner-pages.css';
import './plugins.css';

const { packages, icons } = published as Catalog;

const LIST_PATH = '/plugins';
const READY_COUNT = packages.filter((item) => item.ready).length;
const APP_URL = 'https://app.rox.one/';
const GROUP_CHOICES: { id?: GroupId; title: string }[] = [
  { title: 'Все' },
  ...GROUPS,
];

const TONES: Record<GroupId, Tone> = {
  bots: 'mail',
  agents: 'doc',
  docs: 'call',
  dev: 'task',
  work: 'mail',
  connect: 'call',
  watch: 'task',
  look: 'doc',
};

/** How far along the row the pointer lifts its neighbours, in marks. */
const REACH = 7;

function PackageIcon(props: { name: string }) {
  return (
    <span class="plugins-icon" aria-hidden="true">
      <svg viewBox="0 0 256 256" fill="currentColor">
        <path d={icons[props.name]} />
      </svg>
    </span>
  );
}

function Cards(props: { packages: CatalogPackage[]; onOpen?: () => void }) {
  let list!: HTMLUListElement;
  // Again after a filter: cards that came back are new elements.
  createEffect(
    on(
      () => props.packages,
      () => onCleanup(washWhenSeen(list.querySelectorAll<HTMLElement>('a')))
    )
  );
  return (
    <ul ref={list} class="plugins-cards">
      <For each={props.packages}>
        {(item) => (
          <li data-tone={TONES[item.group]}>
            <A href={packagePath(item)} onClick={() => props.onOpen?.()}>
              <PackageIcon name={item.icon} />
              <h3>{item.name}</h3>
              <p>{item.summary}</p>
              <small>
                {accessSummary(item)}
                <Show when={!item.ready}>
                  <span class="plugins-soon">Скоро</span>
                </Show>
              </small>
            </A>
          </li>
        )}
      </For>
    </ul>
  );
}

/** One mark per package, as tall as the number of permissions it asks for. */
function Ticks(props: {
  shown: Set<CatalogPackage>;
  onOpen: (item: CatalogPackage) => void;
}) {
  const [pointed, setPointed] = createSignal<CatalogPackage>();
  const narrowed = () => props.shown.size < packages.length;
  let row!: HTMLDivElement;
  // The marks grow out of the line, the middle first.
  onEngine(loadAnime, ({ animate, stagger }) => {
    const growth = animate(row.children, {
      scaleY: [0, 1],
      duration: 900,
      delay: stagger(7, { from: 'center' }),
      ease: 'outElastic(1, .7)',
      onComplete: () => growth.revert(),
    });
    return () => growth.revert();
  });
  const lift = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const box = row.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * packages.length;
    [...row.children].forEach((mark, index) => {
      const near = Math.max(0, 1 - Math.abs(index + 0.5 - at) / REACH);
      (mark as HTMLElement).style.setProperty('--near', near.toFixed(2));
    });
  };
  const rest = () => {
    setPointed(undefined);
    for (const mark of row.children)
      (mark as HTMLElement).style.removeProperty('--near');
  };
  return (
    <>
      {/* A picture of the list below, which has the same links for keyboards
          and screen readers. */}
      <div
        ref={row}
        class="plugins-ticks"
        aria-hidden="true"
        onPointerMove={lift}
        onPointerLeave={rest}
      >
        <For each={packages}>
          {(item) => (
            <i
              data-tone={TONES[item.group]}
              classList={{
                'is-on': narrowed() && props.shown.has(item),
                'is-off': !props.shown.has(item),
              }}
              style={{
                height: `${24 + (item.group === 'bots' ? 6 : Math.min(item.permissions.length, 6)) * 12.5}%`,
              }}
              onPointerEnter={() => setPointed(item)}
              onClick={() => props.onOpen(item)}
            />
          )}
        </For>
      </div>
      <p class="plugins-key">
        <span>
          Штрих обозначает пакет. Чем он выше, тем больше доступов просит. Боты
          стоят слева и самые высокие: они работают с вашими доступами.
        </span>
        <b aria-hidden="true">
          <Show when={pointed()}>
            {(item) => `${item().name}. ${accessSummary(item())}`}
          </Show>
        </b>
      </p>
    </>
  );
}

function PackageList(props: { onOpen: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const filter = createMemo(() => parseFilter(location.search));
  const matching = createMemo(() => matchPackages(packages, filter()));
  const visible = createMemo(() => {
    const { group } = filter();
    return group
      ? matching().filter((item) => item.group === group)
      : matching();
  });
  const shown = createMemo(() => new Set(visible()));
  const groupCount = (id?: GroupId) =>
    id
      ? matching().filter((item) => item.group === id).length
      : matching().length;
  let search!: HTMLInputElement;
  let groups!: HTMLElement;
  let list!: HTMLDivElement;
  let engine: SpringEngine | undefined;
  onEngine(loadSpring, (loaded) => {
    engine = loaded;
    return slideMark(groups, loaded);
  });
  const go = (address: string) => {
    const change = () => navigate(address, { replace: true, scroll: false });
    if (engine) glide(list, '.plugins-cards li', change, engine);
    else change();
  };

  const apply = (change: Partial<CatalogFilter>) => {
    const next = { ...filter(), ...change };
    const params = new URLSearchParams();
    if (next.query.trim()) params.set('q', next.query.trim());
    if (next.group) params.set('group', next.group);
    if (next.type) params.set('type', next.type);
    if (next.platform) params.set('platform', next.platform);
    if (next.free) params.set('free', '1');
    if (next.ready) params.set('ready', '1');
    const query = params.toString();
    go(query ? `${LIST_PATH}?${query}` : LIST_PATH);
  };

  // The address follows the field, never the other way while someone types.
  createEffect(() => {
    const { query } = filter();
    if (document.activeElement !== search) search.value = query;
  });

  const reset = () => {
    search.value = '';
    go(LIST_PATH);
    // The button disappears with the message.
    search.focus();
  };

  return (
    <>
      <header class="plugins-hero">
        <h1>
          <Words text="Что можно добавить в Rox" />
        </h1>
        <p>
          Расширения и боты для почты, документов, задач и кода. У каждого
          заранее видно, к чему он получит доступ.
        </p>
        <p class="plugins-note">
          Сейчас работают {countPackages(READY_COUNT)} из {packages.length}.
          Остальные отмечены «Скоро»: в приложении они видны, но своё дело пока
          не делают.
        </p>
        <div class="plugins-search">
          <IconSearch aria-hidden="true" />
          <input
            ref={search}
            type="search"
            autocomplete="off"
            aria-label="Поиск по каталогу"
            placeholder="Например, письма или GitHub"
            value={untrack(() => filter().query)}
            onInput={(event) => apply({ query: event.currentTarget.value })}
          />
        </div>
        <Ticks
          shown={shown()}
          onOpen={(item) => {
            props.onOpen();
            navigate(packagePath(item));
          }}
        />
      </header>

      <div class="plugins-body">
        <nav ref={groups} class="plugins-groups" aria-label="Группы">
          <span class="rx-slide" aria-hidden="true" />
          <For each={GROUP_CHOICES}>
            {(group) => (
              <button
                type="button"
                aria-pressed={filter().group === group.id}
                onClick={() => apply({ group: group.id })}
              >
                <i data-tone={group.id && TONES[group.id]} aria-hidden="true" />
                {group.title}
                <span>{groupCount(group.id)}</span>
              </button>
            )}
          </For>
        </nav>

        <div ref={list}>
          <div class="plugins-tools" role="group" aria-label="Фильтры">
            <select
              class="plugins-group-select"
              aria-label="Группа"
              onChange={(event) =>
                apply({
                  group: GROUPS.find(
                    ({ id }) => id === event.currentTarget.value
                  )?.id,
                })
              }
            >
              <For each={GROUP_CHOICES}>
                {(group) => (
                  <option
                    value={group.id ?? ''}
                    selected={filter().group === group.id}
                  >
                    {group.id ? group.title : 'Все группы'} (
                    {groupCount(group.id)})
                  </option>
                )}
              </For>
            </select>
            <select
              aria-label="Тип"
              onChange={(event) =>
                apply({
                  type:
                    (event.currentTarget.value as CatalogFilter['type']) ||
                    undefined,
                })
              }
            >
              <option value="">Любой тип</option>
              <For each={Object.entries(PACKAGE_TYPES)}>
                {([value, title]) => (
                  <option value={value} selected={filter().type === value}>
                    {title}
                  </option>
                )}
              </For>
            </select>
            <select
              aria-label="Где работает"
              onChange={(event) =>
                apply({
                  platform:
                    (event.currentTarget.value as CatalogFilter['platform']) ||
                    undefined,
                })
              }
            >
              <option value="">Платформа</option>
              <For each={Object.entries(PLATFORMS)}>
                {([value, title]) => (
                  <option value={value} selected={filter().platform === value}>
                    {title}
                  </option>
                )}
              </For>
            </select>
            <label>
              <input
                type="checkbox"
                checked={filter().ready}
                onChange={(event) =>
                  apply({ ready: event.currentTarget.checked })
                }
              />
              Уже работают
            </label>
            <label>
              <input
                type="checkbox"
                checked={filter().free}
                onChange={(event) =>
                  apply({ free: event.currentTarget.checked })
                }
              />
              Без доступов
            </label>
            <output aria-live="polite">
              {countPackages(visible().length)}
            </output>
          </div>

          <Show
            when={visible().length > 0}
            fallback={
              <section class="plugins-empty">
                <h2>Ничего не нашлось</h2>
                <p>
                  {matching().length > 0
                    ? `В других группах есть ${countPackages(matching().length)}.`
                    : 'Попробуйте другое слово или снимите фильтры.'}
                </p>
                <button type="button" class="plugins-pill" onClick={reset}>
                  Показать весь каталог
                </button>
              </section>
            }
          >
            <For
              each={GROUPS.filter(({ id }) =>
                visible().some((item) => item.group === id)
              )}
            >
              {(group) => {
                const items = createMemo(() =>
                  visible().filter((item) => item.group === group.id)
                );
                return (
                  <section class="plugins-group">
                    <header>
                      <h2>{group.title}</h2>
                      <span>{items().length}</span>
                    </header>
                    <p>{group.text}</p>
                    <Cards packages={items()} onOpen={props.onOpen} />
                  </section>
                );
              }}
            </For>
          </Show>
        </div>
      </div>
    </>
  );
}

function PackageDetails(props: { item: CatalogPackage; listPath: string }) {
  const group = () => groupById(props.item.group);
  const nearby = () =>
    packages
      .filter((item) => item.group === props.item.group && item !== props.item)
      .slice(0, 3);
  let article!: HTMLElement;
  onMount(() =>
    onCleanup(
      washWhenSeen(article.querySelectorAll<HTMLElement>('.plugins-box'))
    )
  );
  return (
    <article
      ref={article}
      class="plugins-package"
      data-tone={TONES[props.item.group]}
    >
      <A href={props.listPath} class="plugins-back">
        ← Каталог
      </A>
      <header>
        <PackageIcon name={props.item.icon} />
        <div>
          <h1 tabindex="-1">
            <Words text={props.item.name} />
          </h1>
          <p>{props.item.summary}</p>
        </div>
        <Show
          when={props.item.ready}
          fallback={<span class="plugins-soon">Скоро</span>}
        >
          <a class="plugins-pill is-dark" href={APP_URL}>
            Открыть Rox
          </a>
        </Show>
      </header>
      <Show when={!props.item.ready}>
        <p class="plugins-note">
          Пока не работает. Пакет виден в приложении, но Rox ещё не даёт ему
          всего, что нужно для описанного ниже.
        </p>
      </Show>

      <div class="plugins-columns">
        <div>
          <section class="plugins-box">
            <h2>Что делает</h2>
            <p>{props.item.description}</p>
          </section>
          <section class="plugins-box">
            <h2>К чему получит доступ</h2>
            <Show
              when={props.item.permissions.length > 0}
              fallback={
                <Show
                  when={props.item.group === 'bots'}
                  fallback={<p>Пакет не запрашивает доступов.</p>}
                >
                  <p>
                    Бот может читать то, что видите вы в Rox, и обращаться к
                    сервисам, которые вы подключили. Новый бот отвечает во всех
                    ваших каналах. Каналы, сервисы и то, что бот делает сам,
                    настраиваются в его профиле.
                  </p>
                  <Show when={props.item.services}>
                    {(services) => (
                      <p>Рассчитан на сервис {services().join(', ')}.</p>
                    )}
                  </Show>
                </Show>
              }
            >
              <ul>
                <For each={sortedPermissions(props.item)}>
                  {(permission) => (
                    <li>
                      <span
                        classList={{ 'is-acting': permission.reach !== 'read' }}
                      >
                        {REACHES[permission.reach]}
                      </span>
                      {permission.text}
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </section>
        </div>
        <aside class="plugins-box" aria-label="О пакете">
          <dl>
            <div>
              <dt>Версия</dt>
              <dd>{props.item.version}</dd>
            </div>
            <div>
              <dt>Обновлено</dt>
              <dd>{formatUpdated(props.item.updated)}</dd>
            </div>
            <div>
              <dt>Где работает</dt>
              <dd>
                {props.item.platforms
                  .map((platform) => PLATFORMS[platform])
                  .join(', ')}
              </dd>
            </div>
            <div>
              <dt>Автор</dt>
              <dd>{props.item.author}</dd>
            </div>
            <Show when={props.item.basedOn}>
              {(repository) => (
                <div>
                  <dt>Основан на</dt>
                  <dd>
                    <a href={repository()} rel="noopener">
                      {new URL(repository()).pathname.slice(1)}
                    </a>
                  </dd>
                </div>
              )}
            </Show>
            <div>
              <dt>Лицензия</dt>
              <dd>{props.item.license}</dd>
            </div>
            <div>
              <dt>Код пакета</dt>
              <dd>{props.item.id}</dd>
            </div>
          </dl>
        </aside>
      </div>

      <section class="plugins-nearby">
        <h2>Рядом в группе «{group().title}»</h2>
        <Cards packages={nearby()} />
      </section>
    </article>
  );
}

const scrollRoot = () => document.getElementById('app-scroll-root');

/** Serves both `/plugins` and `/plugins/:package`. */
export default function PluginsPage() {
  const params = useParams();
  const location = useLocation();
  const item = createMemo(() =>
    packages.find(({ id }) => packageSlug(id) === params.package)
  );

  // Where the reader left the list, for the way back from a package.
  let listPath = LIST_PATH;
  let listScroll = 0;
  const leaveList = () => {
    listPath = `${LIST_PATH}${location.search}`;
    listScroll = scrollRoot()?.scrollTop ?? 0;
  };

  createRenderEffect(() => {
    const current = item();
    // Not in search results while most of the list is marked «Скоро».
    const noindex = true;
    if (current)
      setPageSeo({
        title: `${current.name} · Расширения Rox`,
        description: current.summary,
        path: packagePath(current),
        lang: 'ru',
        noindex,
      });
    else
      setPageSeo({
        title: params.package
          ? 'Пакет не найден · Rox'
          : 'Расширения и боты · Rox',
        description:
          'Расширения и боты для почты, документов, задач и кода. У каждого видно, к чему он получит доступ.',
        path: LIST_PATH,
        lang: 'ru',
        noindex,
      });
  });

  let page!: HTMLDivElement;
  let engine: SpringEngine | undefined;
  onMount(() => onCleanup(washOnPress(page)));
  onEngine(loadSpring, (loaded) => {
    engine = loaded;
    return undefined;
  });
  // The icon of the pressed card becomes the icon of the opened page.
  let pressed: DOMRect | undefined;
  const press = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    pressed = event.target
      .closest('.plugins-cards a')
      ?.querySelector('.plugins-icon')
      ?.getBoundingClientRect();
  };
  createEffect(
    on(
      () => params.package,
      (slug, previous) => {
        const back = !slug && `${LIST_PATH}${location.search}` === listPath;
        const settle = () => {
          if (slug) page.querySelector('h1')?.focus({ preventScroll: true });
          else if (back) {
            page
              .querySelector<HTMLElement>(
                `.plugins-cards a[href$="/${previous}"]`
              )
              ?.focus({ preventScroll: true });
            scrollRoot()?.scrollTo({ top: listScroll });
          }
        };
        const parts = page.querySelector<HTMLElement>('.plugins-package');
        const icon = parts?.querySelector<HTMLElement>('header .plugins-icon');
        const from = pressed;
        pressed = undefined;
        const arriving = engine
          ? [
              ...(parts?.querySelectorAll<HTMLElement>(
                '.plugins-columns, .plugins-nearby, header > div'
              ) ?? []),
            ]
          : [];
        const flying = engine && from ? icon : undefined;
        // Kept back until the page stands where it is read from: shown at once,
        // it would be seen finished for a moment and then start over.
        for (const part of arriving) part.style.opacity = '0';
        if (flying) flying.style.visibility = 'hidden';
        // The site scrolls every new page to its top in the next frame, so the
        // place in the list is set again after that.
        requestAnimationFrame(() => {
          settle();
          requestAnimationFrame(() => {
            settle();
            if (!engine) return;
            if (flying && from) {
              flying.style.visibility = '';
              flyFrom(flying, from, engine);
            }
            for (const part of arriving) enterPage(part, engine);
          });
        });
      },
      { defer: true }
    )
  );

  return (
    <div class="light-page plugins" lang="ru" ref={page} onClick={press}>
      <Show when={params.package} fallback={<PackageList onOpen={leaveList} />}>
        <Show
          when={item()}
          keyed
          fallback={
            <section class="plugins-empty">
              <h1 tabindex="-1">Такого пакета нет</h1>
              <p>Возможно, его убрали из каталога или в адресе опечатка.</p>
              <A class="plugins-pill" href={LIST_PATH}>
                Показать весь каталог
              </A>
            </section>
          }
        >
          {(current) => <PackageDetails item={current} listPath={listPath} />}
        </Show>
      </Show>
      <footer>
        <p>Каталог собирается из подписанного списка пакетов Rox.</p>
        <a href="https://rox.directory">Rox Directory</a>
        <A href="/sdk">SDK и API для разработчиков</A>
        <a href="https://github.com/rox-one/rox">GitHub</a>
      </footer>
    </div>
  );
}
