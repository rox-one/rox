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
    text: 'Harness Rox сжимает контекст, берёт повторное из кэша и для каждого шага выбирает подходящую модель. Качество остаётся прежним.',
    href: '/agents',
  },
  {
    id: 'mail',
    icon: 'mail',
    title: 'Почта',
    aside: 'с вашим именем на',
    strong: '@rox.one',
    text: 'Личный, рабочий и командный ящик в одном списке. Письма общего ящика можно назначать людям.',
    href: '/email',
  },
  {
    id: 'chat',
    icon: 'chat',
    title: 'Чаты',
    aside: 'с виджетами, задачами и агентами внутри',
    text: 'Каналы, ветки и личные сообщения. Опрос, созвон, файлы и задачи открываются прямо в разговоре.',
    href: '/channels',
  },
  {
    id: 'call',
    icon: 'call',
    title: 'Звонки',
    aside: OPEN.callNotes
      ? 'с живой онлайн-расшифровкой и ИИ-итогами'
      : 'по ссылке и без аккаунта',
    text: OPEN.callNotes
      ? 'Видеозвонки по ссылке и для гостей без аккаунта. Онлайн-расшифровка в реальном времени, ИИ-сводка по ходу встречи и мгновенная выгрузка задач — бесплатно навсегда.'
      : 'Видеозвонки по ссылке, в том числе для гостей без аккаунта. Бесплатно навсегда. Расшифровка сохраняется после звонка, итоги скоро.',
    href: '/calls',
  },
  {
    id: 'drive',
    icon: 'drive',
    title: 'Диск',
    aside: '1 ТБ – бесплатно, навсегда',
    text: 'Файлы из писем, чатов и задач лежат рядом, и всё находится одним поиском.',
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
    aside: 'с онлайн-присутствием и совместной работой',
    text: 'Видно, кто сейчас в тексте и где стоит курсор. Правки и комментарии появляются у всех сразу.',
    href: '/documents',
  },
  {
    id: 'note',
    icon: 'note',
    title: 'Заметки',
    aside: 'которые команда пишет вместе онлайн',
    text: 'Коллеги видны прямо в строке, которую правят. Внутри вложенные пункты, таблицы, метки и граф связей.',
    href: '/documents',
  },
  {
    id: 'database',
    icon: 'database',
    title: 'Базы данных',
    aside: 'в любом виде',
    text: 'Одни и те же записи таблицей, доской или на хронологии.',
    href: '/databases',
  },
  {
    id: 'crm',
    icon: 'crm',
    title: 'CRM',
    aside: 'с письмами и звонками клиента',
    text: 'Сделки двигаются по этапам, а вся переписка остаётся в карточке.',
    href: '/crm',
  },
  {
    id: 'table',
    icon: 'table',
    title: 'Таблицы',
    aside: 'с формулами, автоматизацией и ИИ',
    text: 'Привычные формулы, диаграммы и вопросы к ячейкам обычными словами.',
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
    aside: 'с синхронизацией GitHub и мгновенной передачей агентам',
    text: 'Исполнителем может быть человек или агент. Агент берётся сразу, а запрос на слияние виден в карточке задачи.',
    href: '/tasks',
  },
  {
    id: 'routine',
    icon: 'routine',
    title: 'Сценарии',
    aside: 'которые запускаются сами',
    text: OPEN.routineRuns
      ? '10 000 автоматизаций в месяц каждому бесплатно: по расписанию, письму или сообщению.'
      : 'По расписанию, письму или сообщению в канале. Каждый запуск остаётся в истории.',
    href: '/routines',
  },
  {
    id: 'form',
    icon: 'form',
    title: 'Формы',
    aside: 'с ответом сразу в базе',
    text: 'Условия меняют вопросы по ходу, а встречу можно назначить сразу после ответов.',
    href: '/forms',
  },
] as const satisfies readonly Module[];

export type ModuleId = (typeof MODULES)[number]['id'];
