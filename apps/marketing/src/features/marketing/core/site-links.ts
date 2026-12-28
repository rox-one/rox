import { OPEN } from './availability';

/** One source for the links in the header, its menus, the footer and the home. */

export const SIGNUP_PATH = '/app/signup';
export const LOGIN_PATH = '/app/login';
export const DOCS_PATH = '/docs';
export const CHANGELOG_PATH = '/changelog';
export const GITHUB_URL = 'https://github.com/rox-one/rox';
export const STATS_URL = 'https://stats.rox.one';
export const API_GUIDE_PATH = '/docs/developers/api';

export type SiteIconName =
  | 'agent'
  | 'calendar'
  | 'call'
  | 'canvas'
  | 'chat'
  | 'code'
  | 'connect'
  | 'crm'
  | 'database'
  | 'doc'
  | 'drive'
  | 'form'
  | 'help'
  | 'link'
  | 'lock'
  | 'mail'
  | 'note'
  | 'plugin'
  | 'review'
  | 'routine'
  | 'search'
  | 'skill'
  | 'start'
  | 'stats'
  | 'table'
  | 'task'
  | 'team';

export type ProductLink = {
  icon: SiteIconName;
  title: string;
  description: string;
  /** Without an address the entry is text marked «Скоро». */
  href?: string;
};

export type ProductGroup = {
  title: string;
  items: readonly ProductLink[];
};

/** The names and icons follow the sections of the app. */
const WORKSPACE_GROUPS: readonly ProductGroup[] = [
  {
    title: 'Общение',
    items: [
      {
        icon: 'mail',
        title: 'Почта',
        description: 'Рабочая и личная в одном окне',
        href: '/email',
      },
      {
        icon: 'chat',
        title: 'Чаты',
        description: 'Каналы и личные сообщения',
        href: '/channels',
      },
      {
        icon: 'call',
        title: 'Звонки',
        description: OPEN.callNotes
          ? 'Видео с живой расшифровкой'
          : 'Видеовстречи по ссылке',
        href: '/calls',
      },
      {
        icon: 'calendar',
        title: 'Календарь',
        description: 'Встречи и ссылки для записи',
        href: '/calendar',
      },
    ],
  },
  {
    title: 'Работа',
    items: [
      {
        icon: 'task',
        title: 'Задачи',
        description: 'Свои, командные и для агентов',
        href: '/tasks',
      },
      {
        icon: 'doc',
        title: 'Документы',
        description: 'Тексты и заметки с таблицами',
        href: '/documents',
      },
      {
        icon: 'canvas',
        title: 'Доски',
        description: 'Схемы, папки и канбан',
        href: '/canvas',
      },
      {
        icon: 'drive',
        title: 'Диск',
        description: 'Файлы и папки команды',
        href: '/drive',
      },
    ],
  },
  {
    title: 'Данные',
    items: [
      {
        icon: 'crm',
        title: 'CRM',
        description: 'Клиенты из переписки и сделки',
        href: '/crm',
      },
      {
        icon: 'database',
        title: 'Базы данных',
        description: 'Любые записи и свойства',
        href: '/databases',
      },
      {
        icon: 'table',
        title: 'Таблицы',
        description: 'Расчёты рядом с документами',
        href: '/spreadsheets',
      },
      {
        icon: 'form',
        title: 'Формы',
        description: 'Ответы сразу в базе',
        href: '/forms',
      },
    ],
  },
];

const AI_LINKS: readonly ProductLink[] = [
  {
    icon: 'agent',
    title: 'Агенты',
    description: 'Работают в чатах и задачах',
    href: '/agents',
  },
  {
    icon: 'routine',
    title: 'Сценарии',
    description: 'Запуск по расписанию и событию',
    href: '/routines',
  },
  {
    icon: 'skill',
    title: 'Навыки',
    description: 'Инструкции, которым следуют агенты',
    href: '/skills',
  },
  {
    icon: 'connect',
    title: 'Свой ИИ',
    description: 'Свои агенты по ACP, клиенты по MCP',
    href: OPEN.mcp || OPEN.roxd ? '/docs/AI/bring-your-own' : undefined,
  },
  {
    icon: 'stats',
    title: 'Статистика',
    description: 'Кто в сети, модели и токены',
    href: STATS_URL,
  },
];

const EXTENSION_LINKS: readonly ProductLink[] = [
  {
    icon: 'plugin',
    title: 'Плагины',
    description: 'Дополнения и боты для Rox',
    href: '/plugins',
  },
  {
    icon: 'connect',
    title: 'Интеграции',
    description: 'Почта, календари и сервисы',
    href: '/integrations',
  },
  {
    icon: 'review',
    title: 'GitHub',
    description: 'Проверка кода внутри Rox',
    href: OPEN.github ? '/github' : undefined,
  },
  {
    icon: 'code',
    title: 'SDK',
    description: 'Свои приложения на TypeScript',
    href: '/sdk',
  },
];

export const PRODUCT_GROUPS: readonly ProductGroup[] = [
  ...WORKSPACE_GROUPS,
  { title: 'ИИ', items: AI_LINKS },
];

export type HeaderMenu = {
  id: string;
  title: string;
  groups: readonly ProductGroup[];
};

export type HeaderLink = {
  title: string;
  href: string;
  /** Always wears the «New» badge. */
  isNew?: boolean;
};

export type SiteLink = {
  title: string;
  href: string;
};

/** Somebody can install Rox on something. */
export const HAS_APPS = OPEN.installers.length + OPEN.phoneApps.length > 0;

/** The page always opens Rox in the browser; the apps join it once published. */
export const DOWNLOAD_LINK: SiteLink = {
  title: HAS_APPS ? 'Скачать' : 'Приложения',
  href: '/download',
};

/** The sections of the header, in order. The rest lives in the footer. */
export const HEADER_ITEMS: readonly (HeaderMenu | HeaderLink)[] = [
  { id: 'workspace', title: 'Единое приложение', groups: WORKSPACE_GROUPS },
  { id: 'ai', title: 'ИИ', groups: [{ title: 'ИИ', items: AI_LINKS }] },
  { title: 'Документация', href: DOCS_PATH },
  { title: 'Тарифы', href: '/pricing' },
  { title: 'Changelog', href: CHANGELOG_PATH, isNew: true },
  {
    id: 'extensions',
    title: 'Расширения',
    groups: [{ title: 'Расширения', items: EXTENSION_LINKS }],
  },
  ...(HAS_APPS ? [DOWNLOAD_LINK] : []),
];

export const FOOTER_LINKS: readonly SiteLink[] = [
  { title: 'Тарифы', href: '/pricing' },
  DOWNLOAD_LINK,
  { title: 'Что заменяет Rox', href: '/replace-apps' },
  ...(OPEN.imports
    ? [{ title: 'Переезд в Rox', href: '/docs/switch-to-macro' }]
    : []),
  { title: 'Безопасность', href: '/docs/security' },
  { title: 'Поддержка', href: '/docs/support' },
  { title: 'Статистика', href: STATS_URL },
  { title: 'Исходный код', href: GITHUB_URL },
  ...(OPEN.legal
    ? [
        { title: 'Условия', href: '/terms' },
        { title: 'Конфиденциальность', href: '/privacy' },
      ]
    : []),
];

/** Links that leave the website open in a new tab. */
export const isExternal = (href: string) => /^https?:/.test(href);
