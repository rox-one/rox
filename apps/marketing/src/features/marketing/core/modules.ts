import { OPEN } from './availability';
import type { SiteIconName } from './site-links';

export type Module = {
  id: string;
  icon: SiteIconName;
  /** The name of the part, the same as in the menu. */
  title: string;
  /** What the card of the home page says instead of the name. */
  heading?: string;
  /** Follows the heading in quiet type, as one sentence with it. */
  aside?: string;
  text: string;
  href: string;
};

/** The parts of Rox that the home page shows as working cards, in order. */
export const MODULES = [
  {
    id: 'agent',
    icon: 'agent',
    title: 'Агенты',
    text: 'Поручите работу словами. Агент покажет каждый шаг и вернёт готовый документ, задачу или запись.',
    href: '/agents',
  },
  {
    id: 'mail',
    icon: 'mail',
    title: 'Почта',
    heading: 'Почта с адресом',
    aside: 'с вашим именем на домене rox.one',
    text: 'Личный, рабочий и командный ящик в одном списке. Письма общего ящика можно назначать людям.',
    href: '/email',
  },
  {
    id: 'chat',
    icon: 'chat',
    title: 'Чаты',
    heading: 'Чаты и каналы',
    text: 'Каналы, личные сообщения и ветки обсуждений. Агент отвечает в них рядом с людьми.',
    href: '/channels',
  },
  {
    id: 'call',
    icon: 'call',
    title: 'Звонки',
    text: OPEN.callNotes
      ? 'По ссылке и для гостей без аккаунта. Расшифровка в реальном времени и итоги после встречи, бесплатно навсегда.'
      : 'Видеозвонки по ссылке, в том числе для гостей без аккаунта. Бесплатно навсегда, расшифровка и итоги скоро.',
    href: '/calls',
  },
  {
    id: 'drive',
    icon: 'drive',
    title: 'Диск',
    aside: 'на 1 терабайт навсегда',
    text: 'Место есть у каждого, бесплатно. Файлы и папки команды с одним поиском.',
    href: '/drive',
  },
  {
    id: 'task',
    icon: 'task',
    title: 'Задачи',
    text: 'Список, проекты и открытая карточка рядом. Исполнителем может быть человек или агент.',
    href: '/tasks',
  },
  {
    id: 'doc',
    icon: 'doc',
    title: 'Документы',
    text: 'Пишите вместе, комментируйте и упоминайте задачи, письма и людей.',
    href: '/documents',
  },
  {
    id: 'note',
    icon: 'note',
    title: 'Заметки',
    text: 'Вложенная структура, таблицы внутри пунктов, метки и граф связей.',
    href: '/documents',
  },
  {
    id: 'database',
    icon: 'database',
    title: 'Базы данных',
    text: 'Одни и те же записи таблицей, доской или на хронологии.',
    href: '/databases',
  },
  {
    id: 'crm',
    icon: 'crm',
    title: 'CRM',
    text: 'Сделки двигаются по этапам, а письма и звонки остаются в карточке клиента.',
    href: '/crm',
  },
  {
    id: 'table',
    icon: 'table',
    title: 'Таблицы',
    text: 'Умные таблицы, похожие на Excel: формулы, автоматизация и встроенный ИИ.',
    href: '/spreadsheets',
  },
  {
    id: 'canvas',
    icon: 'canvas',
    title: 'Доски',
    text: 'Схемы и наброски, которые рисуют вместе.',
    href: '/canvas',
  },
  {
    id: 'calendar',
    icon: 'calendar',
    title: 'Календарь',
    text: 'Участники, метки и звонок внутри встречи. Агента можно позвать на неё заранее.',
    href: '/calendar',
  },
  {
    id: 'routine',
    icon: 'routine',
    title: 'Сценарии',
    text: OPEN.routineRuns
      ? '10 000 автоматизаций в месяц каждому бесплатно: по расписанию, письму или сообщению.'
      : 'Работа запускается сама: по расписанию, письму или сообщению в канале.',
    href: '/routines',
  },
  {
    id: 'form',
    icon: 'form',
    title: 'Формы',
    text: 'Ответ на форму сразу становится записью в базе.',
    href: '/forms',
  },
] as const satisfies readonly Module[];

export type ModuleId = (typeof MODULES)[number]['id'];
