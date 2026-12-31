import { OPEN } from './availability';
import type { SiteIconName } from './site-links';

export type Module = {
  id: string;
  icon: SiteIconName;
  /** The name of the part, the same as in the menu. */
  title: string;
  /** Follows the name in quiet type, as one sentence with it. */
  aside: string;
  /** The end of the aside that stands out. */
  strong?: string;
  text: string;
  href: string;
};

/** The parts of Rox that the home page shows as working cards, in order. */
export const MODULES = [
  {
    id: 'agent',
    icon: 'agent',
    title: 'Агенты',
    aside: 'с экономией 70%+',
    text: 'Rox сжимает контекст, берёт повторы из кэша и сам подбирает модель для каждого шага. Качество остаётся прежним.',
    href: '/agents',
  },
  {
    id: 'mail',
    icon: 'mail',
    title: 'Почта',
    aside: 'с вашим именем на',
    strong: '@rox.one',
    text: 'Личная, рабочая и командная почта в одном списке. Письмо из общего ящика можно поручить коллеге.',
    href: '/email',
  },
  {
    id: 'chat',
    icon: 'chat',
    title: 'Чаты',
    aside: 'с виджетами, задачами и агентами внутри',
    text: 'Каналы, ветки и личные сообщения. Опросы, звонки, файлы и задачи открываются прямо в разговоре.',
    href: '/channels',
  },
  {
    id: 'call',
    icon: 'call',
    title: 'Звонки',
    aside: OPEN.callNotes
      ? 'с живой онлайн-расшифровкой и ИИ-итогами'
      : 'по одной ссылке',
    text: OPEN.callNotes
      ? 'Видеозвонки по ссылке и для гостей без аккаунта. Онлайн-расшифровка в реальном времени, ИИ-сводка по ходу встречи и мгновенная выгрузка задач — бесплатно навсегда.'
      : 'Гостю не нужен аккаунт, а вам не нужно платить: звонки бесплатны навсегда. Расшифровка сохранится после разговора, итоги скоро.',
    href: '/calls',
  },
  {
    id: 'drive',
    icon: 'drive',
    title: 'Диск',
    aside: '1 ТБ бесплатно и навсегда',
    text: 'Файлы из писем, чатов и задач собираются сами, и любой находится одним поиском.',
    href: '/drive',
  },
  {
    id: 'canvas',
    icon: 'canvas',
    title: 'Доски',
    aside: 'для схем, папок и канбана',
    text: 'Положите на полотно целую папку, соедините несколько досок и ведите задачи тут же, вместе с командой.',
    href: '/canvas',
  },
  {
    id: 'doc',
    icon: 'doc',
    title: 'Документы',
    aside: 'где правят вместе',
    text: 'Видно, кто сейчас в тексте и где стоит курсор. Правки и комментарии появляются у всех сразу.',
    href: '/documents',
  },
  {
    id: 'note',
    icon: 'note',
    title: 'Заметки',
    aside: 'с разметкой и связями',
    text: 'Вложенные пункты, таблицы и метки. Граф показывает, какие заметки ссылаются друг на друга.',
    href: '/documents',
  },
  {
    id: 'database',
    icon: 'database',
    title: 'Базы данных',
    aside: 'в любом виде',
    text: 'Одни и те же записи смотрите таблицей, доской или на шкале времени.',
    href: '/databases',
  },
  {
    id: 'crm',
    icon: 'crm',
    title: 'CRM',
    aside: 'из вашей переписки',
    text: 'Сделки идут по этапам, а письма и звонки клиента уже лежат в карточке.',
    href: '/crm',
  },
  {
    id: 'table',
    icon: 'table',
    title: 'Таблицы',
    aside: 'с формулами, автоматизацией и ИИ',
    text: 'Формулы и диаграммы привычные, а о цифрах можно спросить обычными словами.',
    href: '/spreadsheets',
  },
  {
    id: 'calendar',
    icon: 'calendar',
    title: 'Календарь',
    aside: 'со звонком внутри встречи',
    text: 'Участники, метки и запись по ссылке. Агента можно позвать на встречу заранее.',
    href: '/calendar',
  },
  {
    id: 'task',
    icon: 'task',
    title: 'Задачи',
    aside: 'для людей и агентов',
    text: 'Назначьте задачу коллеге или агенту: агент возьмётся сразу. Запрос на слияние из GitHub виден в карточке.',
    href: '/tasks',
  },
  {
    id: 'routine',
    icon: 'routine',
    title: 'Сценарии',
    aside: 'которые запускаются сами',
    text: OPEN.routineRuns
      ? '10 000 автоматизаций в месяц каждому бесплатно: по расписанию, письму или сообщению.'
      : 'По расписанию, после письма или сообщения в канале. Каждый запуск остаётся в истории.',
    href: '/routines',
  },
  {
    id: 'form',
    icon: 'form',
    title: 'Формы',
    aside: 'с ответом сразу в базе',
    text: 'Условия решают, кто пройдёт дальше, а в конце гость сам выбирает время встречи.',
    href: '/forms',
  },
] as const satisfies readonly Module[];

export type ModuleId = (typeof MODULES)[number]['id'];
